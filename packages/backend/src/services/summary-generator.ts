import { v4 as uuidv4 } from 'uuid';
import { ollamaChat } from './ollama-client.js';
import { pool } from '../db/index.js';
import { redis, REDIS_KEYS } from '../redis/index.js';
import { getSubTopicReputation } from './reputation-engine.js';
import { detectLanguage } from './localization.js';
import { extractUrls } from './url-utils.js';
import type { ProcessedMessage, ParticipantInfo, ParticipantRating, SummaryReport, SystemPrompt, NumericAlias } from '@omnis/shared';

/**
 * Validates a SummaryReport before using it to update the heatmap.
 * Rejects invalid data to prevent corrupting the heatmap state.
 */
export function validateReportForHeatmap(report: SummaryReport): { valid: boolean; error?: string } {
  if (!report.subTopicId || report.subTopicId.trim().length === 0) {
    return { valid: false, error: 'Missing subTopicId' };
  }
  if (!Number.isFinite(report.consensusLevel)) {
    return { valid: false, error: 'consensusLevel must be a finite number' };
  }
  if (report.consensusLevel < 0 || report.consensusLevel > 100) {
    return { valid: false, error: 'consensusLevel must be 0-100' };
  }
  if (report.participantCount <= 0) {
    return { valid: false, error: 'participantCount must be > 0' };
  }
  return { valid: true };
}

/**
 * Triggers a heatmap update after a summary report is saved.
 *
 * ASYNC (fire-and-forget): This runs without blocking room closure.
 * The room closes immediately, and the heatmap updates in the background.
 *
 * VALIDATION: Only updates heatmap if the report data passes validation.
 * This prevents corrupted/incomplete data from affecting the global heatmap.
 *
 * UPDATES:
 * 1. PostgreSQL consensus_stats (persistent, aggregated)
 * 2. PostgreSQL sub_topics consensus_level
 * 3. Redis heatmap:{subTopicId} (live state for real-time display)
 * 4. Publishes 'heatmap-update' event via Redis Pub/Sub for connected clients
 */
export async function triggerHeatmapUpdate(report: SummaryReport): Promise<void> {
  // Validate before updating
  const validation = validateReportForHeatmap(report);
  if (!validation.valid) {
    console.warn(`[Summary] Heatmap update skipped — ${validation.error}`);
    return;
  }

  const { subTopicId, consensusLevel } = report;

  try {
    // 1. Update PostgreSQL consensus_stats (UPSERT)
    await pool.query(
      `INSERT INTO consensus_stats (sub_topic_id, agreement_percentage, total_reports, last_updated)
       VALUES ($1, $2, 1, NOW())
       ON CONFLICT (sub_topic_id)
       DO UPDATE SET
         agreement_percentage = (
           (consensus_stats.agreement_percentage * consensus_stats.total_reports + $2) /
           (consensus_stats.total_reports + 1)
         ),
         total_reports = consensus_stats.total_reports + 1,
         last_updated = NOW()`,
      [subTopicId, consensusLevel]
    );

    // 2. Update sub_topics consensus_level
    await pool.query(
      `UPDATE sub_topics SET consensus_level = $1 / 100.0, last_updated = NOW() WHERE id = $2`,
      [consensusLevel, subTopicId]
    );

    // 3. Update Redis heatmap live state
    const heatmapKey = REDIS_KEYS.heatmap(subTopicId);
    await redis.hset(heatmapKey, {
      consensus: (consensusLevel / 100).toString(),
      lastUpdated: new Date().toISOString(),
    });

    // 4. Publish heatmap-update event for real-time clients
    await redis.publish('heatmap-update', JSON.stringify({
      subTopicId,
      consensus: consensusLevel / 100,
      timestamp: new Date().toISOString(),
    }));

  } catch (err) {
    // Log without exposing report content
    console.error(`[Summary] Heatmap update failed — subTopicId: ${subTopicId}, error: ${err instanceof Error ? err.name : 'unknown'}`);
  }
}

// Ollama is used instead of OpenAI — see ollama-client.ts

/**
 * Generates a summary report when a chat room closes.
 *
 * ANONYMITY:
 * - The input messages have ALREADY been processed by AI Mediator (PII removed)
 * - The report contains NO session tokens, only numeric aliases and ratings
 * - Conclusions are thematic — about the DISCUSSION, not the people
 *
 * @param roomId - The room being summarized
 * @param subTopicId - The sub-topic this room belongs to
 * @param superTopicId - The super-topic this room belongs to
 * @param messages - All processed messages from the session (already PII-free)
 * @param participants - Participant info (alias + reputation in sub-topic)
 * @param systemPrompt - The room's system prompt (for context)
 * @param startTime - When the room was created
 * @param acceptLanguage - Optional Accept-Language header for localization
 * @returns The generated SummaryReport
 */
export async function generateReport(
  roomId: string,
  subTopicId: string,
  superTopicId: string,
  messages: ProcessedMessage[],
  participants: ParticipantInfo[],
  systemPrompt: SystemPrompt,
  startTime: Date,
  acceptLanguage?: string
): Promise<SummaryReport> {
  const endTime = new Date();
  const durationMinutes = Math.round((endTime.getTime() - startTime.getTime()) / 60000);

  // Detect target language from Accept-Language header
  const language = detectLanguage(acceptLanguage);

  // Build participant ratings (alias + star level based on sub-topic reputation)
  const participantRatings: ParticipantRating[] = participants.map(p => ({
    alias: p.alias,
    subTopicStars: Math.round(p.reputation.starIntensity * 5), // 0-5 stars
  }));

  // Generate conclusions via AI (in the detected language)
  const conclusions = await generateConclusions(messages, systemPrompt, language);

  // Estimate consensus level from message patterns
  const consensusLevel = estimateConsensus(messages);

  // Compute authority rating from participant star ratings
  const authorityRating = computeAuthorityRating(participantRatings);

  // Compute discussion rating from message diversity, depth, and consensus
  const discussionRating = computeDiscussionRating(messages, consensusLevel);

  // Extract source URLs from messages
  const sourceLinks = extractUrls(messages);

  // Resolve assumptions document link from sub-topic data
  const assumptionsDocumentLink = await resolveAssumptionsDocumentLink(subTopicId);

  // Build the report
  const reportId = uuidv4();
  const report: SummaryReport = {
    id: reportId,
    superTopicId,
    subTopicId,
    dateRange: { start: startTime, end: endTime },
    duration: durationMinutes,
    participantCount: participants.length,
    participantRatings,
    conclusions,
    systemPromptLink: `/api/rooms/${roomId}/prompt`,
    consensusLevel,
    createdAt: endTime,
    authorityRating,
    discussionRating,
    sourceLinks,
    assumptionsDocumentLink,
  };

  // Persist to PostgreSQL
  await pool.query(
    `INSERT INTO summary_reports 
     (id, chat_room_id, sub_topic_id, super_topic_id, start_time, end_time, duration_minutes, 
      participant_count, participant_ratings, conclusions, consensus_level, system_prompt_link, created_at,
      authority_rating, discussion_rating, source_links, assumptions_document_link)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
    [
      reportId, roomId, subTopicId, superTopicId,
      startTime, endTime, durationMinutes,
      participants.length, JSON.stringify(participantRatings),
      JSON.stringify(conclusions), consensusLevel,
      report.systemPromptLink, endTime,
      authorityRating, discussionRating, JSON.stringify(sourceLinks), assumptionsDocumentLink,
    ]
  );

  // ASYNC: Trigger heatmap update (fire-and-forget — don't block room closure)
  triggerHeatmapUpdate(report).catch((err) => {
    console.error(`[Summary] Heatmap trigger failed — error: ${err instanceof Error ? err.name : 'unknown'}`);
  });

  return report;
}

/**
 * Uses Ollama to generate 5-10 concise conclusions from the discussion.
 * The systemPrompt provides context about what the discussion was about.
 *
 * THEMATIC ONLY: Conclusions are about the discussion content, NOT about individuals.
 */
export async function generateConclusions(
  messages: ProcessedMessage[],
  systemPrompt: SystemPrompt,
  language: string = 'he'
): Promise<string[]> {
  if (messages.length === 0) {
    return ['לא נוצרו מסקנות — הדיון היה קצר מדי.'];
  }

  const promptContext = systemPrompt.clauses.map(c => c.content).join('\n');
  const messageTexts = messages
    .filter(m => m.processingType !== 'filtered')
    .map(m => `[${m.senderAlias}]: ${m.content}`)
    .join('\n');

  // Map language codes to display names for the AI prompt
  const languageNames: Record<string, string> = {
    he: 'Hebrew (עברית)',
    en: 'English',
    ar: 'Arabic (العربية)',
    ru: 'Russian (Русский)',
    fr: 'French (Français)',
    es: 'Spanish (Español)',
    de: 'German (Deutsch)',
  };
  const languageName = languageNames[language] || 'Hebrew (עברית)';

  try {
    const systemPrompt = `You are a discussion summarizer. Generate 5-10 concise conclusions (מסקנות) from the following discussion.

DISCUSSION TOPIC/RULES:
${promptContext}

RULES:
1. Write conclusions in ${languageName}
2. Each conclusion should be 1-2 sentences maximum
3. Focus on THEMATIC insights, NOT on individual participants
4. Do NOT reference participants by alias number
5. Capture the key arguments, agreements, disagreements, and insights
6. Return ONLY a JSON array of strings: ["conclusion1", "conclusion2", ...]
7. Minimum 5, maximum 10 conclusions`;

    const userMessage = `Discussion messages:\n${messageTexts}`;

    const text = await ollamaChat(systemPrompt, userMessage, { temperature: 0.3 });
    if (!text) {
      return getFallbackConclusions();
    }

    const parsed = JSON.parse(text) as string[];

    // Ensure minimum 5 conclusions
    if (parsed.length < 5) {
      while (parsed.length < 5) {
        parsed.push('נקודה נוספת לבחינה בהמשך.');
      }
    }

    // Cap at maximum 10 conclusions
    return parsed.slice(0, 10);
  } catch {
    return getFallbackConclusions();
  }
}

/**
 * Returns fallback conclusions when AI is unavailable.
 * Always returns exactly 5 generic but meaningful conclusions.
 */
function getFallbackConclusions(): string[] {
  return [
    'הדיון כלל מגוון עמדות ונקודות מבט.',
    'המשתתפים דנו בהיבטים שונים של הנושא.',
    'נוצרו כמה נקודות הסכמה ומחלוקת.',
    'הדיון תרם להבנה מעמיקה יותר של הנושא.',
    'ניתן להמשיך ולפתח את הרעיונות שעלו.',
  ];
}

/**
 * Resolves the assumptions document link for a sub-topic.
 * Queries the sub_topics table for an assumptions_document_link field.
 * Returns null if the field doesn't exist or no link is available.
 */
async function resolveAssumptionsDocumentLink(subTopicId: string): Promise<string | null> {
  try {
    const result = await pool.query<{ assumptions_document_link?: string | null }>(
      `SELECT assumptions_document_link FROM sub_topics WHERE id = $1`,
      [subTopicId]
    );
    if (result.rows.length > 0 && result.rows[0].assumptions_document_link) {
      return result.rows[0].assumptions_document_link;
    }
    return null;
  } catch {
    // Column may not exist yet or query may fail — graceful fallback to null
    return null;
  }
}

/**
 * Estimates consensus level (0-100) from message patterns.
 * Simple heuristic based on participation balance and message distribution.
 *
 * Higher consensus = more balanced participation among all senders.
 * Lower consensus = conversation dominated by fewer participants.
 */
export function estimateConsensus(messages: ProcessedMessage[]): number {
  if (messages.length === 0) return 50;

  const validMessages = messages.filter(m => m.processingType !== 'filtered');
  if (validMessages.length === 0) return 50;

  // Heuristic: ratio of unique senders to expected max (5)
  const uniqueSenders = new Set(validMessages.map(m => m.senderAlias));
  const participationBalance = Math.min(uniqueSenders.size / 5, 1); // 0-1

  // Base consensus at 50, adjusted by participation balance (+/- 20)
  return Math.round(50 + (participationBalance * 20));
}

/**
 * Builds ParticipantInfo array from Redis data.
 * Fetches each participant's reputation from the Reputation Engine's Redis cache.
 *
 * CONSISTENCY: Uses the SAME getSubTopicReputation() function that powers
 * the star bar in the UI, ensuring the report matches what users see in real-time.
 *
 * @param roomId - The room ID to get alias mappings from
 * @param subTopicId - The sub-topic for reputation lookup
 * @returns ParticipantInfo array ready for generateReport()
 */
export async function buildParticipantInfo(
  roomId: string,
  subTopicId: string
): Promise<ParticipantInfo[]> {
  const aliasesKey = REDIS_KEYS.aliases(roomId);

  // Get all session→alias mappings from Redis
  const aliasEntries = await redis.hgetall(aliasesKey);

  const participantInfos: ParticipantInfo[] = [];

  for (const [sessionToken, aliasStr] of Object.entries(aliasEntries)) {
    const alias = parseInt(aliasStr, 10) as NumericAlias;

    // Use the SAME reputation function that powers the UI star bar
    const reputation = await getSubTopicReputation(sessionToken, subTopicId);

    participantInfos.push({
      alias,
      reputation,
    });
  }

  return participantInfos;
}

/**
 * Calculates room duration from Redis-stored creation time.
 *
 * @param roomId - The room to calculate duration for
 * @returns Duration in minutes, and the start/end timestamps
 */
export async function calculateRoomDuration(roomId: string): Promise<{
  startTime: Date;
  endTime: Date;
  durationMinutes: number;
}> {
  const roomKey = REDIS_KEYS.room(roomId);
  const createdAt = await redis.hget(roomKey, 'createdAt');

  const startTime = createdAt ? new Date(createdAt) : new Date();
  const endTime = new Date();
  const durationMinutes = Math.max(0, Math.round((endTime.getTime() - startTime.getTime()) / 60000));

  return { startTime, endTime, durationMinutes };
}

/**
 * Converts star intensity (0-1) to star count (0-5).
 * This is the same mapping used by the frontend ReputationBar component.
 *
 * Ensures consistency between what the user sees during the discussion
 * and what appears in the summary report.
 */
export function intensityToStars(intensity: number): number {
  return Math.round(Math.min(Math.max(intensity, 0), 1) * 5);
}

/**
 * Builds ParticipantRating array from ParticipantInfo.
 * Extracts only alias + star count (no session info).
 */
export function buildParticipantRatings(participants: ParticipantInfo[]): ParticipantRating[] {
  return participants.map(p => ({
    alias: p.alias,
    subTopicStars: intensityToStars(p.reputation.starIntensity),
  }));
}

/**
 * Computes discussion_rating from message diversity, depth, and consensus.
 *
 * Formula:
 *   diversity = min(uniqueSenders / 5, 1)
 *   depth = min(avgMessageLength / 100, 1)
 *   consensus = consensusLevel / 100
 *   score = round((diversity * 0.3 + depth * 0.4 + consensus * 0.3) * 9 + 1)
 *
 * Result is clamped to 1-10.
 *
 * @param messages - Processed messages from the discussion
 * @param consensusLevel - Consensus level (0-100)
 * @returns Integer rating 1-10
 */
export function computeDiscussionRating(messages: ProcessedMessage[], consensusLevel: number): number {
  // Count unique senders
  const uniqueSenders = new Set(messages.map(m => m.senderAlias)).size;

  // Compute average message length
  const totalLength = messages.reduce((sum, m) => sum + m.content.length, 0);
  const avgMessageLength = messages.length > 0 ? totalLength / messages.length : 0;

  // Compute components
  const diversity = Math.min(uniqueSenders / 5, 1);
  const depth = Math.min(avgMessageLength / 100, 1);
  const consensus = consensusLevel / 100;

  // Weighted formula scaled to 1-10
  const rawScore = (diversity * 0.3 + depth * 0.4 + consensus * 0.3) * 9 + 1;
  const score = Math.round(rawScore);

  // Clamp to 1-10
  return Math.max(1, Math.min(10, score));
}

/**
 * Computes the authority rating for a summary report.
 *
 * Formula: round(average(participant.subTopicStars) * 2), clamped to [1, 10]
 * - subTopicStars ranges 0-5, so average * 2 gives range 0-10
 * - Minimum result is 1 (clamp)
 *
 * @param participantRatings - Array of participant ratings with subTopicStars (0-5)
 * @returns Integer authority rating in range 1-10
 */
export function computeAuthorityRating(participantRatings: ParticipantRating[]): number {
  if (participantRatings.length === 0) {
    return 1;
  }

  const totalStars = participantRatings.reduce((sum, p) => sum + p.subTopicStars, 0);
  const average = totalStars / participantRatings.length;
  const raw = Math.round(average * 2);

  return Math.max(1, Math.min(10, raw));
}
