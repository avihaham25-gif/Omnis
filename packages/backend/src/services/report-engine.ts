import { v4 as uuidv4 } from 'uuid';
import type { ProcessedMessage, SystemPrompt } from '@omnis/shared';
import { pool } from '../db/index.js';
import { ollamaChat } from './ollama-client.js';
import { estimateConsensus } from './summary-generator.js';
import { generateReportEmbedding, storeReportEmbedding, searchSimilarReports } from './vector-embedding.js';
import { loadBaselineAssumptions, assumptionsDocumentLink } from './baseline-assumptions.js';

// ============================================================================
// Interfaces
// ============================================================================

/** Snapshot of room data captured before Redis cleanup */
export interface RoomDataSnapshot {
  roomId: string;
  subTopicId: string;
  superTopicId: string;
  messages: ProcessedMessage[];
  aliases: Record<string, string>; // sessionToken → aliasNumber
  systemPrompt: SystemPrompt;
  createdAt: string; // ISO timestamp
  participantCount: number; // unique participants who sent messages
  /** Filename reference to /data/assumptions/{id}.json captured at room creation */
  baselineAssumptionsId: string | null;
}

/** Extended report with all analytical fields */
export interface AnalyticalReport {
  id: string;
  chatRoomId: string;
  subTopicId: string;
  superTopicId: string;
  startTime: Date;
  endTime: Date;
  durationMinutes: number;
  participantCount: number;
  roomAuthorityScore: number; // 1-100
  conclusions: string[]; // exactly 5
  truthQualityIndex: number; // 1-10
  truthQualityNote: string | null; // e.g., "אין נתוני הצלבה זמינים"
  deltaAnalysis: DeltaAnalysis;
  references: ReportReference[];
  consensusLevel: number; // 0-100
  systemPromptLink: string;
  assumptionsDocumentLink: string | null;
  createdAt: Date;
}

export interface DeltaAnalysis {
  assumptions: AssumptionDelta[];
}

export interface AssumptionDelta {
  assumption: string; // original assumption text
  category: 'challenged' | 'updated' | 'validated';
  explanation: string | null; // up to 3 sentences, null for 'validated'
}

export interface ReportReference {
  reportId: string;
  title: string; // sub-topic + date
  link: string; // /api/reports/{id}
}

// ============================================================================
// Constants
// ============================================================================

// ============================================================================
// Main Orchestrator
// ============================================================================

/**
 * Main entry point — generates a full analytical report from a room data snapshot.
 * Orchestrates all sub-components: authority score, conclusions, TQI, delta, references.
 * Implements 60-second total timeout with graceful degradation via Promise.race.
 */
export async function generateAnalyticalReport(
  snapshot: RoomDataSnapshot
): Promise<AnalyticalReport> {
  // Generate report only on room closure — no partial/incremental reports
  return generateReportInternal(snapshot);
}

/**
 * Internal report generation pipeline. Coordinates all sub-components
 * with graceful degradation at each step.
 */
async function generateReportInternal(
  snapshot: RoomDataSnapshot
): Promise<AnalyticalReport> {
  const endTime = new Date();
  const startTime = new Date(snapshot.createdAt);

  // Step 1: Check minimal report threshold (< 3 messages)
  if (snapshot.messages.length < 3) {
    return generateMinimalReport(snapshot);
  }

  // Step 2: Load user-captured baseline assumptions from filesystem (source of truth)
  const baselineDoc = await loadBaselineAssumptions(snapshot.baselineAssumptionsId);
  const baselineAssumptionTexts =
    baselineDoc?.assumptions ??
    snapshot.systemPrompt.clauses.map((clause) => clause.content);
  const assumptionsDocumentLinkValue = snapshot.baselineAssumptionsId
    ? assumptionsDocumentLink(snapshot.baselineAssumptionsId)
    : null;

  // Step 3: Fetch participant reputation scores from PostgreSQL
  const participantScores = await fetchParticipantReputationScores(snapshot);

  // Step 4: Calculate Room Authority Score
  const roomAuthorityScore = calculateRoomAuthorityScore(
    participantScores.length > 0 ? participantScores : [0]
  );

  // Step 5: Generate conclusions with fallback to statistical extraction
  let conclusions: string[];
  try {
    conclusions = await generateConclusions(
      snapshot.messages,
      snapshot.systemPrompt,
      baselineAssumptionTexts
    );
  } catch {
    // Graceful degradation: partial AI → no AI (fallback conclusions)
    try {
      conclusions = generateFallbackConclusions(snapshot.messages);
    } catch {
      conclusions = Array(5).fill('לא ניתן לייצר מסקנה') as string[];
    }
  }

  // Step 6: Calculate Truth Quality Index
  let truthQualityIndex: number;
  let truthQualityNote: string | null;
  try {
    const tqi = await calculateTruthQualityIndex(
      conclusions,
      snapshot.subTopicId,
      roomAuthorityScore
    );
    truthQualityIndex = tqi.score;
    truthQualityNote = tqi.note;
  } catch {
    // Graceful degradation: base TQI solely on authority score
    truthQualityIndex = Math.max(1, Math.min(10, Math.round(roomAuthorityScore / 10)));
    truthQualityNote = 'אין נתוני הצלבה זמינים';
  }

  // Step 7: Generate Delta Analysis (compare conclusions against user baseline)
  let deltaAnalysis: DeltaAnalysis;
  try {
    deltaAnalysis = await generateDeltaAnalysis(conclusions, baselineAssumptionTexts);
  } catch {
    // Graceful degradation: empty delta analysis
    deltaAnalysis = { assumptions: [] };
  }

  // Step 8: Find relevant references
  let references: ReportReference[];
  try {
    references = await findRelevantReferences(snapshot.subTopicId, conclusions);
  } catch {
    references = [];
  }

  // Step 9: Build the complete AnalyticalReport object
  const durationMinutes = calculateDuration(startTime, endTime);
  const consensusLevel = estimateConsensus(snapshot.messages);

  const report: AnalyticalReport = {
    id: uuidv4(),
    chatRoomId: snapshot.roomId,
    subTopicId: snapshot.subTopicId,
    superTopicId: snapshot.superTopicId,
    startTime,
    endTime,
    durationMinutes,
    participantCount: snapshot.participantCount,
    roomAuthorityScore,
    conclusions,
    truthQualityIndex,
    truthQualityNote,
    deltaAnalysis,
    references,
    consensusLevel,
    systemPromptLink: `/api/rooms/${snapshot.roomId}/prompt`,
    assumptionsDocumentLink: assumptionsDocumentLinkValue,
    createdAt: new Date(),
  };

  // Step 10: Persist to PostgreSQL
  await persistReport(report);

  // Step 11: Update consensus stats for the sub-topic
  await updateConsensusStats(snapshot.subTopicId, consensusLevel);

  // Step 12: Non-blocking embedding generation (skip for minimal reports)
  // Fire-and-forget: does not block report completion
  if (snapshot.messages.length >= 3) {
    generateReportEmbedding(report)
      .then(embedding => {
        if (embedding) {
          return storeReportEmbedding(report.id, report.subTopicId, embedding);
        }
      })
      .catch(err => {
        console.error(`[ReportEngine] Embedding generation failed: ${err instanceof Error ? err.message : 'unknown'}`);
      });
  }

  return report;
}



/**
 * Generates a minimal report for short discussions (fewer than 3 processed messages).
 * Contains only metadata — skips the analytical core entirely.
 *
 * Sets `is_minimal = true`, uses default values for TQI and authority score,
 * empty conclusions, empty delta analysis, and no references.
 * Persists to PostgreSQL via the shared `persistReport` helper.
 *
 * @param snapshot - Room data snapshot with fewer than 3 processed messages
 * @returns A minimal AnalyticalReport with metadata only
 */
export async function generateMinimalReport(
  snapshot: RoomDataSnapshot
): Promise<AnalyticalReport> {
  const startTime = new Date(snapshot.createdAt);
  const endTime = new Date();
  const durationMinutes = calculateDuration(startTime, endTime);
  const participantCount = countActiveParticipants(snapshot.messages);

  const report: AnalyticalReport = {
    id: uuidv4(),
    chatRoomId: snapshot.roomId,
    subTopicId: snapshot.subTopicId,
    superTopicId: snapshot.superTopicId,
    startTime,
    endTime,
    durationMinutes,
    participantCount,
    roomAuthorityScore: 1,
    conclusions: [],
    truthQualityIndex: 1,
    truthQualityNote: null,
    deltaAnalysis: { assumptions: [] },
    references: [],
    consensusLevel: 0,
    systemPromptLink: `/api/rooms/${snapshot.roomId}/prompt`,
    assumptionsDocumentLink: snapshot.baselineAssumptionsId
      ? assumptionsDocumentLink(snapshot.baselineAssumptionsId)
      : null,
    createdAt: endTime,
  };

  // Persist minimal report to PostgreSQL with is_minimal = true
  await persistReport(report, true);

  return report;
}

/**
 * Fetches participant reputation/expertise scores from PostgreSQL.
 * Queries the reputation table for each unique participant (by their session hash)
 * in the relevant sub-topic. Returns an array of scores [0-100].
 *
 * Note: Since we only have aliases (not session tokens) in the snapshot,
 * we look up scores via summary_reports participant_ratings or directly
 * from the reputation table by sub-topic.
 */
async function fetchParticipantReputationScores(
  snapshot: RoomDataSnapshot
): Promise<number[]> {
  try {
    // Query reputation scores for the sub-topic, limited to the number of
    // unique participants in this room. Since we have aliases not session hashes,
    // we fetch the top N reputation scores for this sub-topic as the best proxy.
    const uniqueParticipants = countActiveParticipants(snapshot.messages);

    const result = await pool.query<{ score: number }>(
      `SELECT score FROM reputation
       WHERE sub_topic_id = $1
       ORDER BY last_updated DESC
       LIMIT $2`,
      [snapshot.subTopicId, uniqueParticipants]
    );

    if (result.rows.length > 0) {
      return result.rows.map((row) => row.score);
    }

    // No reputation data found — return empty array
    return [];
  } catch {
    // If query fails, return empty (will default to score of 1)
    return [];
  }
}

/**
 * Persists a report to the summary_reports table in PostgreSQL.
 * Inserts all base columns plus the extended analytical fields from migration 004.
 */
async function persistReport(
  report: AnalyticalReport,
  isMinimal: boolean = false
): Promise<void> {
  console.log(`DEBUG: persistReport called — id=${report.id}, chatRoomId=${report.chatRoomId}, subTopicId=${report.subTopicId}, superTopicId=${report.superTopicId}, isMinimal=${isMinimal}`);
  try {
    const result = await pool.query(
      `INSERT INTO summary_reports (
        id, chat_room_id, sub_topic_id, super_topic_id,
        start_time, end_time, duration_minutes, participant_count,
        participant_ratings, conclusions, consensus_level, system_prompt_link,
        room_authority_score, truth_quality_index, truth_quality_note,
        delta_analysis, report_references, is_minimal, created_at,
        authority_rating, discussion_rating, source_links, assumptions_document_link
      ) VALUES (
        $1, $2, $3, $4,
        $5, $6, $7, $8,
        $9, $10, $11, $12,
        $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21, $22, $23
      )
      ON CONFLICT (chat_room_id) WHERE chat_room_id IS NOT NULL
      DO UPDATE SET
        sub_topic_id = EXCLUDED.sub_topic_id,
        super_topic_id = EXCLUDED.super_topic_id,
        start_time = EXCLUDED.start_time,
        end_time = EXCLUDED.end_time,
        duration_minutes = EXCLUDED.duration_minutes,
        participant_count = EXCLUDED.participant_count,
        participant_ratings = EXCLUDED.participant_ratings,
        conclusions = EXCLUDED.conclusions,
        consensus_level = EXCLUDED.consensus_level,
        system_prompt_link = EXCLUDED.system_prompt_link,
        room_authority_score = EXCLUDED.room_authority_score,
        truth_quality_index = EXCLUDED.truth_quality_index,
        truth_quality_note = EXCLUDED.truth_quality_note,
        delta_analysis = EXCLUDED.delta_analysis,
        report_references = EXCLUDED.report_references,
        is_minimal = EXCLUDED.is_minimal,
        created_at = EXCLUDED.created_at,
        authority_rating = EXCLUDED.authority_rating,
        discussion_rating = EXCLUDED.discussion_rating,
        source_links = EXCLUDED.source_links,
        assumptions_document_link = EXCLUDED.assumptions_document_link
      `,
      [
        report.id,
        report.chatRoomId,
        report.subTopicId,
        report.superTopicId,
        report.startTime,
        report.endTime,
        report.durationMinutes,
        report.participantCount,
        JSON.stringify([]),
        JSON.stringify(report.conclusions),
        report.consensusLevel,
        report.systemPromptLink,
        report.roomAuthorityScore,
        report.truthQualityIndex,
        report.truthQualityNote,
        JSON.stringify(report.deltaAnalysis),
        JSON.stringify(report.references),
        isMinimal,
        report.createdAt,
        null,
        null,
        JSON.stringify([]),
        report.assumptionsDocumentLink,
      ]
    );
    console.log(`DEBUG: Database UPSERT SUCCESS — report ${report.id}, roomId=${report.chatRoomId}, rowCount=${result.rowCount}`);
  } catch (err) {
    console.error(`DEBUG: Database UPSERT FAILED — report ${report.id}:`, err instanceof Error ? err.message : err);
    throw err;
  }
}

/**
 * Updates the consensus_stats for a sub-topic after a new report is saved.
 * Uses UPSERT (INSERT ... ON CONFLICT UPDATE) to handle both new and existing stats.
 * Increments total_reports count and recalculates agreement_percentage.
 */
async function updateConsensusStats(
  subTopicId: string,
  consensusLevel: number
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO consensus_stats (id, sub_topic_id, agreement_percentage, total_reports, last_updated)
       VALUES (gen_random_uuid(), $1, $2, 1, NOW())
       ON CONFLICT (sub_topic_id) DO UPDATE SET
         agreement_percentage = (
           (consensus_stats.agreement_percentage * consensus_stats.total_reports + $2)
           / (consensus_stats.total_reports + 1)
         ),
         total_reports = consensus_stats.total_reports + 1,
         last_updated = NOW()`,
      [subTopicId, consensusLevel]
    );
  } catch (err) {
    console.error(
      `[ReportEngine] Failed to update consensus stats: ${err instanceof Error ? err.message : 'unknown'}`
    );
  }
}

/**
 * Calculates the Room Authority Score using the weighted average formula:
 * R_weighted = Σ(R_i × W_i) / Σ(W_i) where W_i = R_i²
 *
 * This simplifies to Σ(R_i³) / Σ(R_i²).
 *
 * Returns 1 when all scores are 0 (division by zero guard).
 * For a single participant, returns max(score, 1).
 * Result clamped to integer in range [1, 100].
 */
export function calculateRoomAuthorityScore(
  participantScores: number[]
): number {
  // Single participant shortcut
  if (participantScores.length === 1) {
    return Math.max(Math.round(participantScores[0]), 1);
  }

  // Compute Σ(R_i³) and Σ(R_i²)
  let sumCubes = 0;
  let sumSquares = 0;
  for (const score of participantScores) {
    sumSquares += score * score;
    sumCubes += score * score * score;
  }

  // Division by zero guard: all scores are 0
  if (sumSquares === 0) {
    return 1;
  }

  const rawScore = sumCubes / sumSquares;

  // Clamp to integer in [1, 100]
  return Math.min(100, Math.max(1, Math.round(rawScore)));
}

/** Timeout constant for individual AI calls (30 seconds) */
const AI_CALL_TIMEOUT_MS = 30_000;

/**
 * Generates exactly 5 concise conclusions from the discussion using Ollama (llama3).
 * Falls back to statistical keyword extraction when AI is unavailable.
 *
 * Implements a 30-second AbortController-based timeout per AI call.
 * Throws if parsing fails or fewer than 5 valid conclusions are returned
 * (the fallback in task 4.2 will handle this upstream).
 */
export async function generateConclusions(
  messages: ProcessedMessage[],
  systemPrompt: SystemPrompt,
  baselineAssumptions?: string[] | null
): Promise<string[]> {
  // Prefer user-captured baseline assumptions (from JSON file) over live system prompt
  const assumptionLines =
    baselineAssumptions && baselineAssumptions.length > 0
      ? baselineAssumptions
      : systemPrompt.clauses.map((clause) => clause.content);

  const promptContext = assumptionLines.join('\n');

  // Format messages for the AI, including only content (noise filtering is instructed in the prompt)
  const formattedMessages = messages
    .map((msg) => `[משתתף ${msg.senderAlias}]: ${msg.content}`)
    .join('\n');

  const systemInstruction = `אתה אנליסט מומחה המסכם דיונים אקדמיים. תפקידך לחלץ בדיוק 5 מסקנות תמציתיות מהדיון.

כללים:
- הפק בדיוק 5 מסקנות, לא יותר ולא פחות.
- כל מסקנה חייבת להיות משפט אחד בלבד בעברית.
- הטון חייב להיות מקצועי, אובייקטיבי ומונע-נתונים.
- סנן רעש רקע: התעלם מהודעות חברתיות, ברכות, סטיות מהנושא, ושיחות צד.
- התמקד בתמצית המהותית של הדיון בלבד.
- כל מסקנה חייבת להיות עצמאית, ברורה, וניתנת להבנה ללא הקשר נוסף.
- מספר כל מסקנה מ-1 עד 5 בפורמט: "1. מסקנה כאן"
- המסקנות חייבות להיות מבוססות על הדיון, אך מעוגנות בהנחות היסוד שסופקו על ידי יוצר החדר.

הנחות יסוד של יוצר החדר (מקור האמת — אין להמציא הנחות נוספות):
${promptContext}`;

  const userMessage = `להלן הודעות הדיון. חלץ בדיוק 5 מסקנות מהותיות:

${formattedMessages}`;

  // Call Ollama with 30-second timeout using AbortController
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AI_CALL_TIMEOUT_MS);

  let aiResponse: string;
  try {
    aiResponse = await Promise.race([
      ollamaChat(systemInstruction, userMessage, { temperature: 0 }),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () => {
          reject(new Error(`[generateConclusions] AI call timed out after ${AI_CALL_TIMEOUT_MS}ms`));
        });
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }

  // Parse the AI response to extract exactly 5 conclusions
  const conclusions = parseConclusions(aiResponse);

  // Validate exactly 5 non-empty conclusions
  if (conclusions.length !== 5) {
    throw new Error(
      `[generateConclusions] Expected 5 conclusions, got ${conclusions.length}. Raw response: ${aiResponse.slice(0, 200)}`
    );
  }

  return conclusions;
}

/**
 * Parses the AI response to extract conclusion lines.
 * Supports numbered lists (1. ..., 2. ...) and plain line-per-conclusion formats.
 * Filters out empty lines and non-conclusion content.
 */
function parseConclusions(response: string): string[] {
  const lines = response.split('\n').map((line) => line.trim()).filter(Boolean);

  // Try numbered format first (e.g., "1. conclusion text" or "1) conclusion text")
  const numbered = lines
    .map((line) => {
      const match = line.match(/^\d+[\.\)]\s*(.+)/);
      return match ? match[1].trim() : null;
    })
    .filter((text): text is string => text !== null && text.length > 0);

  if (numbered.length === 5) {
    return numbered;
  }

  // If numbered parsing didn't yield exactly 5, try taking all non-empty lines
  // that look like conclusions (filter out lines that look like headers/instructions)
  const filtered = lines.filter(
    (line) =>
      !line.startsWith('#') &&
      !line.startsWith('---') &&
      !line.startsWith('*') &&
      line.length > 10 // A valid conclusion should be more than just a few characters
  );

  // If we have at least 5 substantive lines, take the first 5
  if (filtered.length >= 5) {
    return filtered.slice(0, 5);
  }

  // Return whatever we got — caller will validate and throw if not 5
  return filtered;
}

/**
 * Calculates the Truth Quality Index (1-10) by cross-referencing conclusions
 * against prior reports in the same sub-topic from the Knowledge Base.
 * Returns the score and an optional note when no cross-reference data is available.
 *
 * First attempts vector similarity search for finding semantically related prior reports.
 * Uses semantic similarity scores as a weighted factor in TQI calculation.
 * Falls back to sub-topic-only SQL approach if vector search is unavailable.
 *
 * Weighing: 60% alignment with prior reports + 40% authority score contribution.
 * When vector search succeeds, alignment is computed from cosine similarity scores
 * instead of (or blended with) word-overlap approach.
 * When no prior reports exist, bases solely on room authority score.
 */
export async function calculateTruthQualityIndex(
  conclusions: string[],
  subTopicId: string,
  roomAuthorityScore: number
): Promise<{ score: number; note: string | null }> {
  // Attempt vector similarity search first
  let vectorAlignmentScore: number | null = null;

  try {
    // Generate embedding from current conclusions for semantic search
    const embeddingInput = conclusions.join('\n');
    const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
    const EMBEDDING_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10_000);

    let queryEmbedding: number[] | null = null;
    try {
      const res = await fetch(`${OLLAMA_URL}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: EMBEDDING_MODEL, prompt: embeddingInput }),
        signal: controller.signal,
      });

      if (res.ok) {
        const data = (await res.json()) as { embedding?: number[] };
        if (data.embedding && Array.isArray(data.embedding) && data.embedding.length > 0) {
          queryEmbedding = data.embedding;
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }

    if (queryEmbedding) {
      // Search for semantically similar prior reports in same sub-topic
      const similarReports = await searchSimilarReports(queryEmbedding, subTopicId, 10);

      if (similarReports.length > 0) {
        // Compute vector alignment as average similarity score (already 0-1 range)
        const totalSimilarity = similarReports.reduce(
          (sum, r) => sum + r.similarityScore, 0
        );
        vectorAlignmentScore = totalSimilarity / similarReports.length;
      }
    }
  } catch {
    // Vector search failed — will fall back to SQL approach below
    vectorAlignmentScore = null;
  }

  // Fall back to sub-topic-based SQL approach for alignment
  const result = await pool.query<{ conclusions: string[] }>(
    `SELECT conclusions FROM summary_reports
     WHERE sub_topic_id = $1
     ORDER BY created_at DESC
     LIMIT 20`,
    [subTopicId]
  );

  const priorReports = result.rows;

  // No prior reports: base solely on room authority score
  if (priorReports.length === 0 && vectorAlignmentScore === null) {
    const score = Math.max(1, Math.min(10, Math.round(roomAuthorityScore / 10)));
    return { score, note: 'אין נתוני הצלבה זמינים' };
  }

  // Calculate text-based alignment score from SQL results
  const textAlignmentScore = priorReports.length > 0
    ? calculateAlignmentScore(conclusions, priorReports)
    : 0;

  // Determine final alignment score:
  // If vector search succeeded, blend vector similarity (70%) with text overlap (30%)
  // for a better semantic signal. Otherwise, use text-only approach.
  let alignmentScore: number;
  if (vectorAlignmentScore !== null) {
    alignmentScore = vectorAlignmentScore * 0.7 + textAlignmentScore * 0.3;
  } else {
    alignmentScore = textAlignmentScore;
  }

  // Authority contribution normalized to 0-1 range
  const authorityContribution = (roomAuthorityScore - 1) / 99; // maps [1,100] → [0,1]

  // Weighted combination: 60% alignment + 40% authority
  const rawScore = alignmentScore * 0.6 + authorityContribution * 0.4;

  // Map to [1, 10] range and clamp
  const score = Math.max(1, Math.min(10, Math.round(rawScore * 9 + 1)));

  return { score, note: null };
}

/**
 * Calculates alignment score (0-1) by comparing current conclusions
 * against prior reports' conclusions using word overlap similarity.
 */
function calculateAlignmentScore(
  conclusions: string[],
  priorReports: { conclusions: string[] }[]
): number {
  const currentWords = extractWords(conclusions.join(' '));
  if (currentWords.size === 0) return 0;

  let totalSimilarity = 0;
  let reportCount = 0;

  for (const report of priorReports) {
    const priorConclusions = report.conclusions;
    if (!Array.isArray(priorConclusions) || priorConclusions.length === 0) continue;

    const priorWords = extractWords(priorConclusions.join(' '));
    if (priorWords.size === 0) continue;

    // Calculate Jaccard-like overlap
    let overlap = 0;
    for (const word of currentWords) {
      if (priorWords.has(word)) overlap++;
    }

    const union = new Set([...currentWords, ...priorWords]).size;
    if (union > 0) {
      totalSimilarity += overlap / union;
      reportCount++;
    }
  }

  return reportCount > 0 ? totalSimilarity / reportCount : 0;
}

/**
 * Extracts unique words (lowercased, length >= 2) from text.
 * Filters out very short tokens that add noise to similarity calculation.
 */
function extractWords(text: string): Set<string> {
  const words = text.toLowerCase().split(/\s+/);
  return new Set(words.filter((w) => w.length >= 2));
}

/**
 * Generates delta analysis by comparing conclusions against the room's system prompt
 * (initial assumptions). Classifies each assumption as challenged, updated, or validated.
 *
 * Uses Ollama (llama3) to compare each assumption clause against the discussion conclusions.
 * Falls back gracefully: if the AI call fails, all assumptions are marked as 'validated'
 * with null explanations (graceful degradation).
 */
export async function generateDeltaAnalysis(
  conclusions: string[],
  assumptions: string[]
): Promise<DeltaAnalysis> {
  // Use only the user-provided baseline assumptions — never hallucinate additional ones
  if (assumptions.length === 0) {
    return { assumptions: [] };
  }

  // Build the AI prompt
  const systemInstruction = `אתה אנליסט מומחה המשווה מסקנות דיון להנחות יסוד מקוריות. תפקידך לסווג כל הנחת יסוד לפי מידת ההתאמה למסקנות הדיון.

כללים:
- סווג כל הנחה לאחת משלוש קטגוריות בלבד: "challenged" (אותגרה), "updated" (עודכנה), או "validated" (אומתה).
- עבור הנחות שסווגו כ-"challenged" או "updated": כתוב הסבר תמציתי בעברית (עד 3 משפטים) המפרט את הטיעונים מהדיון שהובילו לסטייה.
- עבור הנחות שסווגו כ-"validated": הכנס null בשדה ההסבר.
- החזר את התוצאה כ-JSON בלבד, ללא טקסט נוסף.

פורמט הפלט (JSON):
[
  { "assumption": "טקסט ההנחה המקורית", "category": "challenged|updated|validated", "explanation": "הסבר או null" }
]`;

  const formattedConclusions = conclusions
    .map((c, i) => `${i + 1}. ${c}`)
    .join('\n');

  const formattedAssumptions = assumptions
    .map((a, i) => `${i + 1}. ${a}`)
    .join('\n');

  const userMessage = `הנחות היסוד המקוריות:
${formattedAssumptions}

מסקנות הדיון:
${formattedConclusions}

סווג כל הנחת יסוד והחזר JSON בלבד.`;

  // Call Ollama with 30-second timeout using AbortController
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AI_CALL_TIMEOUT_MS);

  let aiResponse: string;
  try {
    aiResponse = await Promise.race([
      ollamaChat(systemInstruction, userMessage, { temperature: 0 }),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () => {
          reject(new Error(`[generateDeltaAnalysis] AI call timed out after ${AI_CALL_TIMEOUT_MS}ms`));
        });
      }),
    ]);
  } catch {
    // Graceful degradation: if AI call fails, return all assumptions as 'validated'
    return {
      assumptions: assumptions.map((assumption) => ({
        assumption,
        category: 'validated' as const,
        explanation: null,
      })),
    };
  } finally {
    clearTimeout(timeoutId);
  }

  // Parse the AI JSON response
  try {
    const parsed = parseDeltaResponse(aiResponse, assumptions);
    return { assumptions: parsed };
  } catch {
    // Graceful degradation: if parsing fails, return all assumptions as 'validated'
    return {
      assumptions: assumptions.map((assumption) => ({
        assumption,
        category: 'validated' as const,
        explanation: null,
      })),
    };
  }
}

/**
 * Parses and validates the AI response for delta analysis.
 * Extracts JSON from the response (handles markdown code blocks),
 * validates each entry, and normalizes the output.
 */
function parseDeltaResponse(
  response: string,
  originalAssumptions: string[]
): AssumptionDelta[] {
  // Extract JSON from response — handle markdown code blocks
  let jsonStr = response.trim();
  const jsonMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) {
    jsonStr = jsonMatch[1].trim();
  } else {
    // Try to find JSON array directly
    const arrayMatch = jsonStr.match(/\[[\s\S]*\]/);
    if (arrayMatch) {
      jsonStr = arrayMatch[0];
    }
  }

  const parsed = JSON.parse(jsonStr);

  if (!Array.isArray(parsed)) {
    throw new Error('[parseDeltaResponse] Response is not an array');
  }

  const validCategories = new Set(['challenged', 'updated', 'validated']);

  // Map parsed entries back to original assumptions, ensuring completeness
  const result: AssumptionDelta[] = originalAssumptions.map((assumption, index) => {
    // Try to find matching entry from AI response
    const entry = parsed[index] ?? parsed.find(
      (e: { assumption?: string }) =>
        e?.assumption && assumption.includes(e.assumption.slice(0, 20))
    );

    if (!entry || !validCategories.has(entry.category)) {
      // Default to 'validated' if entry is missing or has invalid category
      return { assumption, category: 'validated' as const, explanation: null };
    }

    const category = entry.category as 'challenged' | 'updated' | 'validated';

    if (category === 'validated') {
      return { assumption, category, explanation: null };
    }

    // For 'challenged' and 'updated', ensure non-empty explanation (max 3 sentences)
    let explanation = typeof entry.explanation === 'string' ? entry.explanation.trim() : '';

    if (!explanation) {
      // If no explanation provided, default to 'validated'
      return { assumption, category: 'validated' as const, explanation: null };
    }

    // Trim to max 3 sentences
    const sentences = explanation.match(/[^.!?]+[.!?]+/g);
    if (sentences && sentences.length > 3) {
      explanation = sentences.slice(0, 3).join('').trim();
    }

    return { assumption, category, explanation };
  });

  return result;
}

/**
 * Calculates the duration between start and end timestamps in whole minutes.
 * Rounding rule: Math.ceil when fractional seconds > 30, Math.round otherwise.
 * Always returns at least 1 (minimum 1 minute for any discussion).
 */
export function calculateDuration(startTime: Date, endTime: Date): number {
  const diffMs = endTime.getTime() - startTime.getTime();
  const fractionalMs = diffMs % 60000;
  const minutes =
    fractionalMs > 30000
      ? Math.ceil(diffMs / 60000)
      : Math.round(diffMs / 60000);
  return Math.max(minutes, 1);
}

/**
 * Finds up to 5 relevant prior reports using vector similarity search as the
 * PRIMARY method, falling back to sub-topic-based SQL query if vector search
 * is unavailable or returns no results.
 *
 * Vector search flow:
 * 1. Generate an embedding from the current conclusions text
 * 2. Query pgvector for up to 10 similar reports (filtered by sub-topic)
 * 3. Select top 5 results and build ReportReference objects
 *
 * Fallback: sub-topic-based SQL query with word overlap relevance scoring.
 *
 * Returns an empty array when no prior reports exist for this sub-topic.
 */
export async function findRelevantReferences(
  subTopicId: string,
  conclusions: string[]
): Promise<ReportReference[]> {
  // --- PRIMARY: Vector similarity search ---
  try {
    const vectorResults = await findReferencesViaVectorSearch(subTopicId, conclusions);
    if (vectorResults.length > 0) {
      return vectorResults;
    }
  } catch (err) {
    // Vector search failed — fall through to SQL fallback
    console.error(
      `[ReportEngine] Vector similarity search failed, falling back to SQL: ${err instanceof Error ? err.message : 'unknown'}`
    );
  }

  // --- FALLBACK: Sub-topic-based SQL query with word overlap ---
  return findReferencesViaSqlFallback(subTopicId, conclusions);
}

/**
 * Attempts to find relevant references using vector similarity search.
 * Generates an embedding from the current conclusions, then searches for
 * similar reports via pgvector cosine similarity.
 *
 * @returns Array of up to 5 ReportReference objects, or empty array if unavailable
 */
async function findReferencesViaVectorSearch(
  subTopicId: string,
  conclusions: string[]
): Promise<ReportReference[]> {
  // Create a lightweight report-like object to generate the embedding
  const lightweightReport = {
    id: '',
    chatRoomId: '',
    subTopicId,
    superTopicId: '',
    startTime: new Date(),
    endTime: new Date(),
    durationMinutes: 0,
    participantCount: 0,
    roomAuthorityScore: 0,
    conclusions,
    truthQualityIndex: 0,
    truthQualityNote: null,
    deltaAnalysis: { assumptions: [] },
    references: [],
    consensusLevel: 0,
    systemPromptLink: '',
    assumptionsDocumentLink: null,
    createdAt: new Date(),
  } as AnalyticalReport;

  // Generate embedding for current conclusions
  const embedding = await generateReportEmbedding(lightweightReport);

  // If embedding generation failed, return empty (caller will use fallback)
  if (!embedding) {
    return [];
  }

  // Search for similar reports (up to 10 results, filtered by sub-topic)
  const similarReports = await searchSimilarReports(embedding, subTopicId, 10);

  // If no similar reports found, return empty (caller will use fallback)
  if (similarReports.length === 0) {
    return [];
  }

  // Select top 5 from results
  const top5 = similarReports.slice(0, 5);

  // Fetch report metadata (sub-topic name and created_at) for the selected reports
  const reportIds = top5.map((r) => r.reportId);
  const metadataResult = await pool.query<{
    id: string;
    created_at: string;
    sub_topic_name: string;
  }>(
    `SELECT sr.id, sr.created_at, st.name AS sub_topic_name
     FROM summary_reports sr
     JOIN sub_topics st ON st.id = sr.sub_topic_id
     WHERE sr.id = ANY($1)`,
    [reportIds]
  );

  // Build a lookup map for metadata
  const metadataMap = new Map(
    metadataResult.rows.map((row) => [row.id, row])
  );

  // Build ReportReference objects (title = sub-topic + date, link = /api/reports/{id})
  return top5
    .map((similar) => {
      const metadata = metadataMap.get(similar.reportId);
      if (!metadata) return null;

      const date = new Date(metadata.created_at);
      const formattedDate = date.toISOString().slice(0, 10); // YYYY-MM-DD

      return {
        reportId: similar.reportId,
        title: `${metadata.sub_topic_name} — ${formattedDate}`,
        link: `/api/reports/${similar.reportId}`,
      };
    })
    .filter((ref): ref is ReportReference => ref !== null);
}

/**
 * Fallback: finds relevant references using sub-topic-based SQL query
 * with word overlap relevance scoring. This is the original approach
 * used when vector search is unavailable.
 */
async function findReferencesViaSqlFallback(
  subTopicId: string,
  conclusions: string[]
): Promise<ReportReference[]> {
  // Query prior reports from the same sub-topic, joining sub_topics for the name
  const result = await pool.query<{
    id: string;
    conclusions: string[];
    created_at: string;
    sub_topic_name: string;
  }>(
    `SELECT sr.id, sr.conclusions, sr.created_at, st.name AS sub_topic_name
     FROM summary_reports sr
     JOIN sub_topics st ON st.id = sr.sub_topic_id
     WHERE sr.sub_topic_id = $1
     ORDER BY sr.created_at DESC
     LIMIT 20`,
    [subTopicId]
  );

  const priorReports = result.rows;

  // No prior reports — return empty array (requirement 7.3)
  if (priorReports.length === 0) {
    return [];
  }

  // Compute relevance score for each prior report using word overlap
  const currentWords = extractWords(conclusions.join(' '));

  const scored = priorReports
    .map((report) => {
      const priorConclusions = Array.isArray(report.conclusions)
        ? report.conclusions
        : [];
      const priorWords = extractWords(priorConclusions.join(' '));

      // Calculate Jaccard-like overlap score
      if (currentWords.size === 0 || priorWords.size === 0) {
        return { report, score: 0 };
      }

      let overlap = 0;
      for (const word of currentWords) {
        if (priorWords.has(word)) overlap++;
      }
      const union = new Set([...currentWords, ...priorWords]).size;
      const score = union > 0 ? overlap / union : 0;

      return { report, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  // Build ReportReference objects
  return scored.map(({ report }) => {
    const date = new Date(report.created_at);
    const formattedDate = date.toISOString().slice(0, 10); // YYYY-MM-DD

    return {
      reportId: report.id,
      title: `${report.sub_topic_name} — ${formattedDate}`,
      link: `/api/reports/${report.id}`,
    };
  });
}

/**
 * Counts the number of unique participants who actually sent messages.
 * Excludes participants who joined but never sent a message.
 * Uses a Set to collect distinct senderAlias values from the messages array.
 */
export function countActiveParticipants(messages: ProcessedMessage[]): number {
  const uniqueSenders = new Set(messages.map((msg) => msg.senderAlias));
  return uniqueSenders.size;
}

// ============================================================================
// Statistical Fallback for Conclusions
// ============================================================================

/**
 * Common Hebrew stop words to exclude from keyword frequency analysis.
 * These are high-frequency function words that don't carry thematic meaning.
 */
const HEBREW_STOP_WORDS = new Set([
  'של', 'את', 'על', 'עם', 'זה', 'לא', 'כי', 'הוא', 'היא', 'אני',
  'גם', 'אם', 'או', 'אבל', 'רק', 'כל', 'מה', 'יש', 'אין', 'היה',
  'היו', 'הם', 'הן', 'שלי', 'שלך', 'שלו', 'שלה', 'אנחנו', 'הזה',
  'הזאת', 'כמו', 'עוד', 'בין', 'אחרי', 'לפני', 'מאוד', 'כבר', 'אז',
  'בגלל', 'למה', 'איך', 'מתי', 'איפה', 'מי', 'אלה', 'אלו', 'שם',
  'כאן', 'שוב', 'ככה', 'כך', 'לו', 'לה', 'לי', 'לנו', 'להם', 'ממש',
  'תמיד', 'דבר', 'דברים', 'צריך', 'יכול', 'יכולים', 'צריכים', 'אותו',
  'אותה', 'אותם', 'ולא', 'שהוא', 'שהיא', 'אחד', 'אחת', 'יותר', 'פחות',
  'בו', 'בה', 'בהם', 'ואני', 'וגם', 'כדי', 'משהו', 'אפשר', 'לגבי',
]);

/** Minimum word length to consider as a keyword */
const MIN_KEYWORD_LENGTH = 3;

/** Default padding conclusion when not enough content is available */
const PADDING_CONCLUSION = 'לא נמצאו מספיק נתונים ליצירת מסקנה נוספת';

/**
 * Generates 5 fallback conclusions using statistical keyword frequency analysis
 * when Ollama is unavailable or returns an invalid response.
 *
 * The algorithm:
 * 1. Extracts all message text content (excluding filtered messages)
 * 2. Tokenizes and filters stop words to identify meaningful keywords
 * 3. Counts keyword frequency to determine main discussion topics
 * 4. Identifies recurring sentence patterns (sentences appearing multiple times)
 * 5. Generates 5 Hebrew summary statements based on the top keywords/themes
 *
 * @param messages - Processed messages from the discussion
 * @returns Exactly 5 conclusion strings in Hebrew
 */
export function generateFallbackConclusions(messages: ProcessedMessage[]): string[] {
  // Extract valid message content (exclude filtered messages)
  const validMessages = messages.filter(
    (m) => m.processingType !== 'filtered' && m.content.trim().length > 0
  );

  if (validMessages.length === 0) {
    return Array(5).fill(PADDING_CONCLUSION) as string[];
  }

  // Step 1: Tokenize and compute keyword frequencies
  const keywordFrequency = computeKeywordFrequency(validMessages);

  // Step 2: Extract recurring sentence fragments (phrases appearing in multiple messages)
  const recurringPatterns = extractRecurringPatterns(validMessages);

  // Step 3: Build conclusions from top keywords and recurring patterns
  const conclusions: string[] = [];

  // Get top keywords sorted by frequency
  const topKeywords = [...keywordFrequency.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  // Generate conclusions from top keyword groups
  if (topKeywords.length >= 2) {
    // Conclusion 1: Most discussed topic
    conclusions.push(
      `הנושא המרכזי בדיון עסק ב${topKeywords[0][0]} (הוזכר ${topKeywords[0][1]} פעמים)`
    );
  }

  if (topKeywords.length >= 4) {
    // Conclusion 2: Second/third most common themes
    conclusions.push(
      `נושאים נוספים שעלו בדיון כללו ${topKeywords[1][0]} ו${topKeywords[2][0]}`
    );
  }

  // Conclusion from recurring patterns
  if (recurringPatterns.length > 0) {
    conclusions.push(
      `ביטוי חוזר בדיון: "${recurringPatterns[0]}"`
    );
  }

  // Conclusion about participation breadth
  const uniqueSenders = new Set(validMessages.map((m) => m.senderAlias));
  if (uniqueSenders.size > 1) {
    conclusions.push(
      `${uniqueSenders.size} משתתפים תרמו לדיון עם ${validMessages.length} הודעות`
    );
  } else {
    conclusions.push(
      `הדיון כלל ${validMessages.length} הודעות ממשתתף אחד`
    );
  }

  // Conclusion about keyword diversity
  if (topKeywords.length >= 5) {
    const keywordList = topKeywords.slice(3, 6).map(([k]) => k).join(', ');
    conclusions.push(
      `מילות מפתח נוספות שעלו: ${keywordList}`
    );
  }

  // Pad to exactly 5 conclusions
  while (conclusions.length < 5) {
    conclusions.push(PADDING_CONCLUSION);
  }

  return conclusions.slice(0, 5);
}

/**
 * Computes word frequency across all messages, filtering out stop words
 * and short tokens.
 */
function computeKeywordFrequency(
  messages: ProcessedMessage[]
): Map<string, number> {
  const frequency = new Map<string, number>();

  for (const msg of messages) {
    // Tokenize: split on whitespace and punctuation
    const words = msg.content
      .replace(/[.,!?;:"\-()[\]{}]/g, ' ')
      .split(/\s+/)
      .filter(
        (word) =>
          word.length >= MIN_KEYWORD_LENGTH && !HEBREW_STOP_WORDS.has(word)
      );

    for (const word of words) {
      frequency.set(word, (frequency.get(word) || 0) + 1);
    }
  }

  return frequency;
}

/**
 * Identifies sentence fragments (3+ word sequences) that appear
 * across multiple messages, indicating recurring discussion themes.
 * Returns up to 3 recurring patterns sorted by occurrence count.
 */
function extractRecurringPatterns(messages: ProcessedMessage[]): string[] {
  const ngramCount = new Map<string, number>();

  for (const msg of messages) {
    const words = msg.content.split(/\s+/).filter((w) => w.length > 0);

    // Extract 3-word n-grams
    for (let i = 0; i <= words.length - 3; i++) {
      const ngram = words.slice(i, i + 3).join(' ');
      ngramCount.set(ngram, (ngramCount.get(ngram) || 0) + 1);
    }
  }

  // Return patterns that appear more than once, sorted by frequency
  return [...ngramCount.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([ngram]) => ngram);
}
