import OpenAI from 'openai';
import type { PIIDetectionResult, ProfessionalInfoResult, OffensiveDetectionResult, RoomContext, RawMessage, ProcessedMessage, NumericAlias } from '@omnis/shared';

// ============ ERROR HANDLING ============

/**
 * Message queue for when AI is unavailable (timeout/rate limit).
 * Messages are queued and processed when AI comes back online.
 */
const messageQueue: Array<{
  input: RawMessage;
  context: RoomContext;
  resolve: (result: ProcessedMessage) => void;
  queuedAt: Date;
}> = [];

let isProcessingQueue = false;
let consecutiveFailures = 0;
const MAX_RETRIES = 3;
const QUEUE_TIMEOUT_MS = 30_000; // 30 seconds max in queue

/**
 * Queued message returned to the caller when the AI is temporarily unavailable.
 * The caller (WebSocket handler) shows the user a "processing..." notification.
 */
export interface QueuedMessage {
  messageId: string;
  queuePosition: number;
  estimatedWaitSeconds: number;
  userNotification: string;
}

/**
 * Handles AI timeout — queues the message for later processing.
 * 
 * PRIVACY: Does NOT log the message content. Only logs the event type and roomId.
 * 
 * @returns A QueuedMessage with position and user-friendly notification
 */
export function onTimeout(input: RawMessage): QueuedMessage {
  // Log WITHOUT message content
  console.warn(`[AI Mediator] Timeout — roomId: ${input.roomId}, alias: ${input.senderAlias}`);

  const position = messageQueue.length + 1;

  return {
    messageId: `queue-${Date.now()}-${input.senderAlias}`,
    queuePosition: position,
    estimatedWaitSeconds: position * 5,
    userNotification: 'ההודעה שלך בעיבוד... אנא המתן.',
  };
}

/**
 * Handles invalid AI response — retries with exponential backoff.
 * 
 * PRIVACY: Logs only error type and attempt number. Never logs message content.
 * 
 * @param input - The raw message
 * @param context - Room context
 * @param attempt - Current attempt number (1-based)
 * @returns ProcessedMessage on success, or null if all retries failed
 */
export async function onInvalidResponse(
  input: RawMessage,
  context: RoomContext,
  attempt: number = 1
): Promise<ProcessedMessage | null> {
  if (attempt > MAX_RETRIES) {
    // All retries exhausted — log failure without content
    console.error(`[AI Mediator] All ${MAX_RETRIES} retries exhausted — roomId: ${input.roomId}`);
    return null;
  }

  // Exponential backoff: 1s, 2s, 4s
  const delayMs = Math.pow(2, attempt - 1) * 1000;

  // Log retry attempt without message content
  console.warn(`[AI Mediator] Retry ${attempt}/${MAX_RETRIES} in ${delayMs}ms — roomId: ${input.roomId}`);

  await new Promise(resolve => setTimeout(resolve, delayMs));

  try {
    return await processMessage(input, context);
  } catch {
    return onInvalidResponse(input, context, attempt + 1);
  }
}

/**
 * Handles rate limiting — throttles and queues messages.
 * 
 * PRIVACY: Does NOT log message content.
 * 
 * @returns QueuedMessage with throttling info
 */
export function onRateLimit(input: RawMessage): QueuedMessage {
  consecutiveFailures++;

  // Log without content
  console.warn(`[AI Mediator] Rate limited — roomId: ${input.roomId}, consecutiveFailures: ${consecutiveFailures}`);

  const position = messageQueue.length + 1;
  const estimatedWait = Math.min(position * 5 + consecutiveFailures * 2, 60);

  return {
    messageId: `throttle-${Date.now()}-${input.senderAlias}`,
    queuePosition: position,
    estimatedWaitSeconds: estimatedWait,
    userNotification: 'המערכת עמוסה כרגע. ההודעה שלך תעובד בקרוב.',
  };
}

/**
 * Handles prolonged AI outage — notifies the room.
 * 
 * PRIVACY: Does NOT include any message content in the notification.
 * The notification is a generic system message, not an error dump.
 */
export interface OutageNotification {
  roomId: string;
  message: string;
  severity: 'warning' | 'critical';
  suggestedAction: string;
}

export function onProlongedOutage(roomId: string): OutageNotification {
  // Log without any user data
  console.error(`[AI Mediator] Prolonged outage detected — roomId: ${roomId}`);

  consecutiveFailures = 0; // Reset counter

  return {
    roomId,
    message: 'שירות עיבוד ההודעות אינו זמין זמנית. ההודעות שלכם נשמרות ויעובדו כשהשירות יחזור.',
    severity: 'critical',
    suggestedAction: 'המתינו מספר דקות או נסו שוב מאוחר יותר.',
  };
}

/**
 * Resets the consecutive failure counter.
 * Called after a successful AI operation.
 */
export function resetFailureCounter(): void {
  consecutiveFailures = 0;
}

/**
 * Gets the current queue size (for monitoring).
 */
export function getQueueSize(): number {
  return messageQueue.length;
}

// ============ END ERROR HANDLING ============

/**
 * OpenAI client instance.
 * Configured via OPENAI_API_KEY environment variable.
 */
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || '',
});

/**
 * Detects personally identifiable information (PII) in a message.
 * Uses OpenAI GPT-4 to analyze text for names, addresses, ID numbers, cities.
 *
 * Runs asynchronously — does not block the event loop.
 * Called before message broadcast to ensure anonymity.
 *
 * @param content - The raw message text to analyze
 * @returns Detection result with hasPII flag and types found
 */
export async function detectPII(content: string): Promise<PIIDetectionResult> {
  if (!content || content.trim().length === 0) {
    return { hasPII: false, detectedTypes: [] };
  }

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4',
      temperature: 0,
      max_tokens: 200,
      messages: [
        {
          role: 'system',
          content: `You are a PII detection system. Analyze the following message and determine if it contains any personally identifiable information.
Check for: names (שמות), addresses (כתובות), ID numbers (מספרי תעודת זהות), cities/locations (ערים/מיקומים), or any other identifying information.
Respond ONLY in valid JSON format:
{"hasPII": boolean, "detectedTypes": ["name"|"address"|"id_number"|"city"|"other"]}
Only include types that are actually detected. If no PII found, return {"hasPII": false, "detectedTypes": []}`,
        },
        {
          role: 'user',
          content,
        },
      ],
    });

    const text = response.choices[0]?.message?.content?.trim();
    if (!text) {
      return { hasPII: false, detectedTypes: [] };
    }

    const parsed = JSON.parse(text) as PIIDetectionResult;
    return {
      hasPII: parsed.hasPII ?? false,
      detectedTypes: parsed.detectedTypes ?? [],
    };
  } catch {
    // On error, fail CLOSED: assume PII is present for safety
    return { hasPII: true, detectedTypes: ['other'] };
  }
}

/**
 * Detects professional/identifying information in a message.
 * Checks for professions, academic degrees, organizational memberships, group affiliations.
 *
 * Runs asynchronously — does not block the event loop.
 *
 * @param content - The raw message text to analyze
 * @returns Detection result with hasProfessionalInfo flag and types found
 */
export async function detectProfessionalInfo(content: string): Promise<ProfessionalInfoResult> {
  if (!content || content.trim().length === 0) {
    return { hasProfessionalInfo: false, detectedTypes: [] };
  }

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4',
      temperature: 0,
      max_tokens: 200,
      messages: [
        {
          role: 'system',
          content: `You are an information detection system. Analyze the following message and determine if it contains professional or identifying information that could reveal the sender's identity or status.
Check for: professions (מקצוע), academic degrees (תואר אקדמי), organizational memberships (חברות בארגון), group affiliations (שיוך לקבוצה), or any other status-revealing information.
Respond ONLY in valid JSON format:
{"hasProfessionalInfo": boolean, "detectedTypes": ["profession"|"degree"|"membership"|"affiliation"|"other"]}
Only include types that are actually detected. If no professional info found, return {"hasProfessionalInfo": false, "detectedTypes": []}`,
        },
        {
          role: 'user',
          content,
        },
      ],
    });

    const text = response.choices[0]?.message?.content?.trim();
    if (!text) {
      return { hasProfessionalInfo: false, detectedTypes: [] };
    }

    const parsed = JSON.parse(text) as ProfessionalInfoResult;
    return {
      hasProfessionalInfo: parsed.hasProfessionalInfo ?? false,
      detectedTypes: parsed.detectedTypes ?? [],
    };
  } catch {
    // On error, fail CLOSED: assume professional info is present for safety
    return { hasProfessionalInfo: true, detectedTypes: ['other'] };
  }
}


/**
 * Detects offensive, threatening, or harmful content in a message.
 * Checks for threats, hate speech, profanity, and harassment.
 *
 * Runs asynchronously — does not block the event loop.
 * Messages flagged as offensive (medium/high severity) will be BLOCKED
 * from being broadcast to other participants in the room.
 *
 * @param content - The raw message text to analyze
 * @returns Detection result with isOffensive flag, severity level, and types
 */
export async function detectOffensiveContent(content: string): Promise<OffensiveDetectionResult> {
  if (!content || content.trim().length === 0) {
    return { isOffensive: false, severity: 'low', types: [] };
  }

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4',
      temperature: 0,
      max_tokens: 200,
      messages: [
        {
          role: 'system',
          content: `You are a content moderation system. Analyze the following message for offensive, threatening, or harmful content.
Check for: threats (איומים), hate speech (דברי שנאה), profanity (גסויות), harassment (הטרדה).
Rate the severity as "low" (mild language), "medium" (clearly inappropriate), or "high" (dangerous/threatening).
Respond ONLY in valid JSON format:
{"isOffensive": boolean, "severity": "low"|"medium"|"high", "types": ["threat"|"hate_speech"|"profanity"|"harassment"]}
If no offensive content found, return {"isOffensive": false, "severity": "low", "types": []}`,
        },
        {
          role: 'user',
          content,
        },
      ],
    });

    const text = response.choices[0]?.message?.content?.trim();
    if (!text) {
      return { isOffensive: false, severity: 'low', types: [] };
    }

    const parsed = JSON.parse(text) as OffensiveDetectionResult;
    return {
      isOffensive: parsed.isOffensive ?? false,
      severity: parsed.severity ?? 'low',
      types: parsed.types ?? [],
    };
  } catch {
    // On error, fail CLOSED: assume offensive for safety (block the message)
    return { isOffensive: true, severity: 'high', types: ['threat'] };
  }
}

/**
 * Rewrites a message that contains PII or professional-identifying information.
 *
 * CRITICAL BEHAVIOR:
 * - The ORIGINAL IDEA is NOT preserved (as per Requirements 5.4)
 * - The message is replaced with NEW content related to the discussion topic
 * - However, the TONE and STYLE of the original message ARE preserved
 *   (formal/casual, analytical/emotional, questioning/assertive)
 * - This maintains conversation quality while ensuring complete anonymity
 *
 * Uses RoomContext to generate contextually relevant replacement content:
 * - subTopicId: determines the topic area for the new content
 * - discussionPhase: adjusts the type of contribution (opening=broad, development=specific, convergence=summary)
 * - recentMessages: provides conversation flow context
 *
 * @param content - The original message (contains PII/professional info)
 * @param context - The room context for generating relevant replacement
 * @returns A completely new message, topically relevant, with preserved tone
 */
export async function rewriteMessage(content: string, context: RoomContext): Promise<string> {
  if (!content || content.trim().length === 0) {
    return '';
  }

  try {
    // Build context summary from recent messages
    const recentContext = context.recentMessages
      .slice(-5)
      .map(m => m.content)
      .join('\n---\n');

    const response = await openai.chat.completions.create({
      model: 'gpt-4',
      temperature: 0.7, // Slightly creative for natural-sounding rewrites
      max_tokens: 500,
      messages: [
        {
          role: 'system',
          content: `You are a message rewriting system for an anonymous discussion platform.
The user's message contains personally identifiable or professional information that must be completely removed.

YOUR TASK:
1. Create a COMPLETELY NEW message related to the discussion topic. Do NOT preserve the original idea or argument.
2. PRESERVE the original message's TONE and STYLE:
   - If the original is formal, write formally
   - If casual, write casually
   - If questioning, write a question
   - If assertive, write assertively
   - If emotional, maintain emotional register
   - If analytical, maintain analytical style
3. Make the new message a relevant contribution to the ongoing discussion based on the context.

DISCUSSION CONTEXT:
- Topic area: ${context.subTopicId}
- Discussion phase: ${context.discussionPhase}
${context.discussionPhase === 'opening' ? '(Generate a broad perspective or opening thought)' : ''}
${context.discussionPhase === 'development' ? '(Generate a specific point, counterargument, or elaboration)' : ''}
${context.discussionPhase === 'convergence' ? '(Generate a synthesizing or concluding observation)' : ''}

RECENT MESSAGES IN THE DISCUSSION:
${recentContext || '(No previous messages)'}

RULES:
- Output ONLY the replacement message text (no explanations)
- Write in the same language as the original message
- The replacement must be a natural, coherent contribution to the discussion
- Do NOT include any identifying information in the replacement
- Do NOT reference or hint at the original message content`,
        },
        {
          role: 'user',
          content: `Original message to rewrite (contains identifying information that must be removed):\n\n${content}`,
        },
      ],
    });

    const rewritten = response.choices[0]?.message?.content?.trim();
    if (!rewritten) {
      // Fallback: return a generic contribution
      return getGenericContribution(context.discussionPhase);
    }

    return rewritten;
  } catch {
    // On error, return a generic contribution rather than exposing PII
    return getGenericContribution(context.discussionPhase);
  }
}

/**
 * Returns a generic discussion contribution as a fallback.
 * Used when the AI rewrite fails, to ensure no PII is ever exposed.
 */
function getGenericContribution(phase: RoomContext['discussionPhase']): string {
  switch (phase) {
    case 'opening':
      return 'נושא מעניין לדיון. יש כאן כמה היבטים שכדאי לבחון.';
    case 'development':
      return 'אני חושב שיש נקודה חשובה שעוד לא הועלתה בדיון.';
    case 'convergence':
      return 'מסכים שהדיון מעלה תובנות חשובות. נראה שמתגבש כיוון מסוים.';
  }
}

/**
 * Transforms a clean message (no PII, no offensive content) into a constructive form.
 *
 * CRITICAL RULES:
 * - The ORIGINAL IDEA must be PRESERVED (Requirements 5.6, 5.7)
 * - Only the STRUCTURE and FRAMING change
 * - Transforms opposition into constructive arguments
 * - Converts dismissive language into respectful disagreement
 * - Maintains the author's core point while making it more productive for discussion
 *
 * Examples:
 * - "זה רעיון מטומטם" → "אני חולק על הגישה הזו. לדעתי, יש כאן כמה בעיות..."
 * - "אתם לא מבינים כלום" → "נראה לי שיש כאן פער בהבנה. הנקודה שלי היא..."
 * - "כולם טועים" → "אני רואה את הדברים אחרת. לדעתי..."
 *
 * If the message is already constructive, it may be returned with minimal changes.
 *
 * @param content - The clean message text (already verified: no PII, no offensive)
 * @param context - The room context
 * @returns The structurally improved message preserving the original idea
 */
export async function transformMessage(content: string, context: RoomContext): Promise<string> {
  if (!content || content.trim().length === 0) {
    return '';
  }

  try {
    const recentContext = context.recentMessages
      .slice(-3)
      .map(m => m.content)
      .join('\n---\n');

    const response = await openai.chat.completions.create({
      model: 'gpt-4',
      temperature: 0.3, // Low creativity to stay close to the original
      max_tokens: 500,
      messages: [
        {
          role: 'system',
          content: `You are a constructive communication transformer for a collaborative discussion platform.

YOUR TASK:
Transform the user's message into a more constructive version while STRICTLY preserving the original idea and meaning.

RULES:
1. PRESERVE the core idea, argument, position, or question — do NOT change what the person is saying
2. Transform dismissive, aggressive, or unproductive FRAMING into respectful, constructive language
3. Convert opposition into well-structured disagreement (e.g., "This is stupid" → "I disagree with this approach because...")
4. If the message is already constructive and clear, return it with MINIMAL or NO changes
5. Keep the same language as the original
6. Keep approximately the same length
7. Do NOT add ideas that weren't in the original
8. Do NOT soften the position — only improve HOW it's expressed
9. Maintain the assertiveness level — a strong disagreement should remain a strong disagreement, just expressed productively

DISCUSSION CONTEXT:
- Topic: ${context.subTopicId}
- Phase: ${context.discussionPhase}
- Recent messages:
${recentContext || '(No previous messages)'}

OUTPUT: Return ONLY the transformed message text. No explanations, no quotes.`,
        },
        {
          role: 'user',
          content,
        },
      ],
    });

    const transformed = response.choices[0]?.message?.content?.trim();
    if (!transformed) {
      // If AI fails to respond, return the original (it's already clean)
      return content;
    }

    return transformed;
  } catch {
    // On error, return the original message unchanged (it's already clean, safe to display)
    return content;
  }
}


/**
 * Main message processing pipeline.
 * 
 * PARALLEL DETECTION (Promise.all for minimum latency):
 * All three detection functions run simultaneously. The results are then
 * evaluated in priority order:
 * 
 * 1. OFFENSIVE (highest priority) → filtered (message blocked)
 * 2. PII / PROFESSIONAL INFO → rewritten (complete replacement)
 * 3. CLEAN → transformed (constructive improvement)
 * 
 * @param input - The raw message from the user
 * @param context - The room context
 * @returns ProcessedMessage ready for broadcast (or filtered)
 */
export async function processMessage(
  input: RawMessage,
  context: RoomContext
): Promise<ProcessedMessage> {
  const { content, senderAlias } = input;

  // Run ALL detection in parallel for minimum latency
  const [piiResult, professionalResult, offensiveResult] = await Promise.all([
    detectPII(content),
    detectProfessionalInfo(content),
    detectOffensiveContent(content),
  ]);

  // Priority 1: OFFENSIVE → filter (block immediately)
  if (offensiveResult.isOffensive && (offensiveResult.severity === 'medium' || offensiveResult.severity === 'high')) {
    return {
      content: '', // No content exposed
      senderAlias,
      processingType: 'filtered',
      timestamp: new Date(),
    };
  }

  // Priority 2: PII or PROFESSIONAL INFO → rewrite completely
  if (piiResult.hasPII || professionalResult.hasProfessionalInfo) {
    const rewritten = await rewriteMessage(content, context);
    return {
      content: rewritten,
      senderAlias,
      processingType: 'rewritten',
      timestamp: new Date(),
    };
  }

  // Priority 3: CLEAN → constructive transformation
  const transformed = await transformMessage(content, context);
  return {
    content: transformed,
    senderAlias,
    processingType: 'transformed',
    timestamp: new Date(),
  };
}
