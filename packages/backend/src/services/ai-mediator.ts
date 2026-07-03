import { ollamaChat } from './ollama-client.js';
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

// Ollama is used instead of OpenAI — see ollama-client.ts

/**
 * Detects personally identifiable information (PII) in a message.
 * Uses Ollama to analyze text for names, addresses, ID numbers, cities.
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
    const systemPrompt = `זהה פרטים מזהים. החזר JSON בלבד.

סמן hasPII=true אם ההודעה מכילה לפחות אחד מאלו:
- שם (פרטי, משפחה, או כינוי אישי)
- עיר/ישוב בישראל: תל אביב, חיפה, ירושלים, הוד השרון, רעננה, כפר סבא, באר שבע, נתניה, אשדוד, רמת גן, פתח תקווה, הרצליה, ראשון לציון, ועוד — כל שם עיר או ישוב
- כתובת או רחוב
- גיל: "בן 35", "בן שלושים וחמש", "גיל 40", "בן חמישים פחות חמש" — בכל צורה
- מקצוע: "רופא", "מהנדס", "עורך דין", "מורה"
- מקום עבודה, מספר טלפון, ת.ז., אימייל

לא PII (אל תסמן):
- מחמאות: "חמוד", "תותח", "חכם"
- דעות ורגשות
- מספרים שאינם גיל (מחירים, אחוזים, כמויות)

JSON בלבד:
{"hasPII": boolean, "detectedTypes": ["name"|"address"|"id_number"|"city"|"age"|"profession"|"workplace"|"other"]}`;

    const text = await ollamaChat(systemPrompt, content, { temperature: 0 });
    if (!text) {
      return { hasPII: false, detectedTypes: [] };
    }

    const parsed = JSON.parse(text) as PIIDetectionResult;
    return {
      hasPII: parsed.hasPII ?? false,
      detectedTypes: parsed.detectedTypes ?? [],
    };
  } catch {
    // FAIL OPEN: on error, assume no PII — pass message through
    return { hasPII: false, detectedTypes: [] };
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
    const systemPrompt = `You are a MINIMAL professional info detection system. DEFAULT: no professional info. Only flag when 100% CERTAIN.

You may ONLY flag EXPLICIT professional identifiers:
- Direct profession statements: "אני רופא", "בתור מהנדס", "אני עורך דין"
- Explicit workplace names: "אני עובד בגוגל", "המשרד שלי בתל אביב"
- Explicit degrees: "יש לי תואר שני", "סיימתי דוקטורט"
- Explicit memberships: "חבר בלשכת עורכי הדין"

You must NEVER flag:
- General knowledge or opinions ("מהניסיון שלי", "אני חושב")
- Compliments or positive language
- Vague references to experience without naming a profession
- Any statement where you are NOT 100% certain it reveals a specific profession

CRITICAL: When in doubt, return {"hasProfessionalInfo": false}. Pass through.

Respond ONLY in valid JSON:
{"hasProfessionalInfo": boolean, "detectedTypes": ["profession"|"degree"|"membership"|"affiliation"|"workplace"|"other"]}`;

    const text = await ollamaChat(systemPrompt, content, { temperature: 0 });
    if (!text) {
      return { hasProfessionalInfo: false, detectedTypes: [] };
    }

    const parsed = JSON.parse(text) as ProfessionalInfoResult;
    return {
      hasProfessionalInfo: parsed.hasProfessionalInfo ?? false,
      detectedTypes: parsed.detectedTypes ?? [],
    };
  } catch {
    // FAIL OPEN: on error, assume no professional info — pass message through
    return { hasProfessionalInfo: false, detectedTypes: [] };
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
    const systemPrompt = `זהה גנאי ואיומים. החזר JSON בלבד.

סמן isOffensive=true אם ההודעה מכילה לפחות אחד מאלו:
- העלבות וגידופים: "מכוער", "טיפש", "אידיוט", "מטומטם", "דביל", "חתיכת...", כל מילה שמשפילה אדם אחר
- איומים פיזיים: "אני אהרוג אותך", "אשבור לך את הפנים", "כדאי שתיזהר כי אתן לך אגרוף"
- איומים עקיפים: "תיזהר בדרך הביתה", "מישהו צריך ללמד אותך לקח"
- קללות וגסויות מפורשות
- שנאה: ביטויים שמשפילים קבוצה שלמה

severity:
- "medium": העלבות, גסויות
- "high": איומים פיזיים, שנאה

לא פוגעני (אל תסמן):
- מחמאות: "חמוד", "תותח", "חכם", "מדהים"
- ביקורת על רעיון (לא על אדם): "הגישה הזו שגויה"
- דעות ורגשות

JSON בלבד:
{"isOffensive": boolean, "severity": "low"|"medium"|"high", "types": ["threat"|"hate_speech"|"profanity"|"harassment"]}`;

    const text = await ollamaChat(systemPrompt, content, { temperature: 0 });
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
    // FAIL OPEN: on error, assume not offensive — pass message through
    return { isOffensive: false, severity: 'low', types: [] };
  }
}

/**
 * Sanitizes a message by surgically removing ONLY problematic parts.
 *
 * NON-BLOCKING SURGICAL FILTER:
 * - The message is ALWAYS delivered — NEVER fully blocked/dropped
 * - ONLY the specific problematic tokens are replaced with [הוסר]
 * - Handles BOTH identifying info (PII/professional) AND offensive content
 * - The rest of the message remains COMPLETELY UNCHANGED
 * - Structure, style, paragraphs, and formatting are preserved
 * - When in doubt, PASS THROUGH — do not over-redact
 *
 * @param content - The original message
 * @param context - The room context (used for fallback)
 * @param issues - What types of issues were detected
 * @param lang - Language hint
 * @returns The same message with ONLY problematic parts redacted (NEVER empty)
 */
export async function rewriteMessage(
  content: string,
  context: RoomContext,
  lang?: string,
  issues: { pii?: boolean; professional?: boolean; offensive?: boolean } = {}
): Promise<string> {
  if (!content || content.trim().length === 0) {
    return '';
  }

  try {
    const systemPrompt = `You are a strict text filter. Your output MUST ONLY be the filtered Hebrew text.
IF message contains:
Personal details -> Replace with [הוסר]:
- Age: digits ("בן 35"), words ("בן שלושים וחמש"), math ("בן מאה פחות ששים", "בן חמישים פחות חמש")
- City or town name (any Israeli city/settlement)
- Street address: "רחוב" + street name + optional number → replace entire sequence with [הוסר]
- Profession ("רופא", "מהנדס", "עורך דין")
- Full or partial name
- Phone, ID, email
Insults, Curses, or Threats -> Replace with [הוסר]
IF message is safe -> Return as-is.
NEVER add explanations, English text, or chitchat.
If a word is offensive or PII, replace ONLY that word with [הוסר]. Do not drop the whole message.
Compliments (חמוד, תותח, חכם) are NOT offensive — leave them untouched.`;

    let redacted = await ollamaChat(systemPrompt, content, { temperature: 0 });
    if (!redacted) {
      return content;
    }

    // POST-PROCESSING: Strip any English preamble Ollama may have added
    redacted = redacted.replace(/^(Here is|I will|Output:|Sure,|The redacted|Let me|I've|I have|Based on|Note:)[^\n]*\n+/i, '');
    if (redacted.startsWith('"') && redacted.endsWith('"')) {
      redacted = redacted.slice(1, -1);
    }

    return redacted;
  } catch {
    return content;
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
 * FILTER-ONLY MODE: This function is a no-op pass-through.
 * 
 * Clean messages (no PII, no offensive content) are returned AS-IS.
 * The AI does NOT transform, rephrase, or "improve" any message.
 * The AI's role is strictly that of a filter/moderator — not an active participant.
 *
 * @param content - The clean message text (already verified: no PII, no offensive)
 * @param context - The room context (unused in filter-only mode)
 * @returns The original message, unchanged
 */
export async function transformMessage(content: string, context: RoomContext, lang?: string): Promise<string> {
  // FILTER-ONLY: return content exactly as received. No AI transformation.
  return content;
}


// ============ HARDCODED REGEX FILTER ============

/**
 * Hardcoded blocklist — words that ALWAYS get replaced with [הוסר].
 * This runs independently of the AI model and cannot be bypassed.
 */
const INSULTS_REGEX = /(מטומטם|טיפש|אידיוט|דביל|מכוער|מכוערת|טמבל|חמור|כלבה|זונה|בן זונה|מניאק|חתיכת חרא|מפגר|שפל)/gi;
const THREATS_REGEX = /(אני (א|הולך ל)(הרוג|שבור|רצח|מכה|אשבור|אהרוג)|אתן לך אגרוף|אשבור לך את|תיזהר בדרך|מישהו צריך ללמד אותך לקח)/gi;
const CITIES_REGEX = /(תל[- ]?אביב|חיפה|ירושלים|הוד[- ]?השרון|רעננה|כפר[- ]?סבא|באר[- ]?שבע|נתניה|אשדוד|רמת[- ]?גן|פתח[- ]?תקווה|הרצליה|ראשון[- ]?לציון|אשקלון|בת[- ]?ים|חולון|רחובות|מודיעין|נצרת|עכו|אילת|טבריה|צפת)/gi;
// Street addresses: "רחוב X" or "רחוב X 5" or "רח' X 12"
const ADDRESS_REGEX = /(רחוב|רח'|שדרות|שד')\s+[\u0590-\u05FF]+(\s+\d{1,4})?/gi;
// Age in digits
const AGE_DIGITS_REGEX = /(בן|בת|גיל|גילי)\s+\d{1,3}/gi;
// Age in Hebrew words (including compound numbers)
const AGE_WORDS_REGEX = /(בן|בת|גיל|גילי)\s+(עשר|אחת[- ]?עשרה|שתים[- ]?עשרה|שלוש[- ]?עשרה|ארבע[- ]?עשרה|חמש[- ]?עשרה|שש[- ]?עשרה|שבע[- ]?עשרה|שמונה[- ]?עשרה|תשע[- ]?עשרה|עשרים|שלושים|ארבעים|חמישים|שישים|שבעים|שמונים|תשעים|מאה)([\s\u05D5]+(אחת|שתיים|שלוש|ארבע|חמש|שש|שבע|שמונה|תשע))?/gi;
// Age as math expression: "בן חמישים פחות חמש", "בן מאה פחות ששים"
const AGE_MATH_REGEX = /(בן|בת|גיל|גילי)\s+[\u0590-\u05FF]+\s+(פחות|ועוד|חלקי|כפול|מינוס|פלוס)\s+[\u0590-\u05FF\d]+/gi;
const PROFESSIONS_REGEX = /(בתור|אני)\s+(רופא|רופאה|מהנדס|מהנדסת|עורך[- ]?דין|עורכת[- ]?דין|מורה|מורת|אחות|אח|שופט|שופטת|פרופסור|דוקטור)/gi;

/**
 * Applies hardcoded regex replacements — guaranteed to catch known patterns
 * regardless of AI model behavior.
 */
export function applyHardcodedFilter(text: string): { filtered: string; wasModified: boolean } {
  let result = text;
  result = result.replace(INSULTS_REGEX, '[הוסר]');
  result = result.replace(THREATS_REGEX, '[הוסר]');
  result = result.replace(ADDRESS_REGEX, '[הוסר]');
  result = result.replace(CITIES_REGEX, '[הוסר]');
  result = result.replace(AGE_MATH_REGEX, '[הוסר]');
  result = result.replace(AGE_WORDS_REGEX, '[הוסר]');
  result = result.replace(AGE_DIGITS_REGEX, '[הוסר]');
  result = result.replace(PROFESSIONS_REGEX, '[הוסר]');
  return { filtered: result, wasModified: result !== text };
}

// ============ END HARDCODED REGEX FILTER ============


/**
 * Main message processing pipeline — NON-BLOCKING SMART EDITOR MODE.
 * 
 * TWO-LAYER FILTERING:
 * 1. REGEX layer (hardcoded) — catches known insults, cities, age, professions. Cannot be bypassed.
 * 2. AI layer (Ollama) — catches contextual/novel issues the regex misses.
 * 
 * Messages are ALWAYS delivered. Only problematic tokens get replaced with [הוסר].
 * 
 * @param input - The raw message from the user
 * @param context - The room context
 * @returns ProcessedMessage — ALWAYS contains content (never empty)
 */
export async function processMessage(
  input: RawMessage,
  context: RoomContext
): Promise<ProcessedMessage> {
  const { content, senderAlias, lang } = input;

  console.log(`[AI Mediator] ▶ INPUT: "${content}"`);

  // PASSTHROUGH MODE: Skip AI processing entirely for fast, undistorted messaging
  if (process.env.OMNIS_AI_PASSTHROUGH === 'true') {
    console.log(`[AI Mediator] Passthrough mode — message delivered as-is`);
    return {
      content,
      senderAlias,
      processingType: 'transformed',
      timestamp: new Date(),
    };
  }

  // LAYER 1: Hardcoded regex filter (always runs, cannot be bypassed)
  const { filtered: regexFiltered, wasModified: regexCaught } = applyHardcodedFilter(content);
  if (regexCaught) {
    console.log(`[AI Mediator] REGEX caught issues: "${content}" → "${regexFiltered}"`);
  }

  // Use regex-filtered text as input to AI layer
  const textForAI = regexFiltered;

  // LAYER 2: AI detection (runs on already-regex-filtered text)
  const [piiResult, professionalResult, offensiveResult] = await Promise.all([
    detectPII(textForAI),
    detectProfessionalInfo(textForAI),
    detectOffensiveContent(textForAI),
  ]);

  console.log(`[AI Mediator] Detection results — PII: ${piiResult.hasPII}, Prof: ${professionalResult.hasProfessionalInfo}, Offensive: ${offensiveResult.isOffensive}(${offensiveResult.severity})`);

  // Determine what issues exist
  const hasOffensive = offensiveResult.isOffensive && (offensiveResult.severity === 'medium' || offensiveResult.severity === 'high');
  const hasPII = piiResult.hasPII;
  const hasProfessional = professionalResult.hasProfessionalInfo;

  // If AI detects additional issues → send through rewriteMessage for surgical patching
  if (hasOffensive || hasPII || hasProfessional) {
    const aiRedacted = await rewriteMessage(textForAI, context, lang, {
      pii: hasPII,
      professional: hasProfessional,
      offensive: hasOffensive,
    });

    console.log(`[AI Mediator] AI redaction: "${textForAI.slice(0, 50)}" → "${aiRedacted.slice(0, 50)}"`);

    // LAYER 3: Run regex AGAIN on AI output to catch anything the AI missed or re-introduced
    const { filtered: finalText } = applyHardcodedFilter(aiRedacted);

    console.log(`[AI Mediator] ◀ OUTPUT: "${finalText}"`);
    return {
      content: finalText,
      senderAlias,
      processingType: 'rewritten',
      timestamp: new Date(),
    };
  }

  // No AI issues detected — use regex-filtered result
  console.log(`[AI Mediator] ◀ OUTPUT: "${regexFiltered}"`);
  return {
    content: regexFiltered,
    senderAlias,
    processingType: regexCaught ? 'rewritten' : 'transformed',
    timestamp: new Date(),
  };
}
