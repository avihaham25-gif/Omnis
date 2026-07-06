import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ProcessedMessage, SystemPrompt } from '@omnis/shared';

// Mock ollama-client before importing report-engine
const mockOllamaChat = vi.hoisted(() => vi.fn());

vi.mock('../src/services/ollama-client.js', () => ({
  ollamaChat: mockOllamaChat,
}));

import { calculateDuration, generateConclusions, generateFallbackConclusions } from '../src/services/report-engine.js';

describe('calculateDuration', () => {
  it('should return 1 minute for exactly 60 seconds', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    const end = new Date('2024-01-01T00:01:00Z');
    expect(calculateDuration(start, end)).toBe(1);
  });

  it('should use Math.ceil when fractional seconds > 30 (e.g., 1 min 31 sec)', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    // 91 seconds = 1 min + 31000ms fractional → ceil(91000/60000) = 2
    const end = new Date('2024-01-01T00:01:31Z');
    expect(calculateDuration(start, end)).toBe(2);
  });

  it('should use Math.round when fractional seconds <= 30 (e.g., 1 min 30 sec)', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    // 90 seconds = 1 min + 30000ms fractional → round(90000/60000) = round(1.5) = 2
    const end = new Date('2024-01-01T00:01:30Z');
    expect(calculateDuration(start, end)).toBe(2);
  });

  it('should use Math.round when fractional seconds = 0 (exact minutes)', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    // 5 minutes exactly → round(5) = 5
    const end = new Date('2024-01-01T00:05:00Z');
    expect(calculateDuration(start, end)).toBe(5);
  });

  it('should return minimum 1 even for very short durations', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    // 5 seconds → fractionalMs = 5000 <= 30000 → Math.round(5000/60000) = round(0.083) = 0 → max(0, 1) = 1
    const end = new Date('2024-01-01T00:00:05Z');
    expect(calculateDuration(start, end)).toBe(1);
  });

  it('should use Math.ceil for 2 min 45 sec (fractional > 30s)', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    // 165 seconds = 2 min + 45000ms fractional → ceil(165000/60000) = ceil(2.75) = 3
    const end = new Date('2024-01-01T00:02:45Z');
    expect(calculateDuration(start, end)).toBe(3);
  });

  it('should use Math.round for 2 min 20 sec (fractional <= 30s)', () => {
    const start = new Date('2024-01-01T00:00:00Z');
    // 140 seconds = 2 min + 20000ms fractional → round(140000/60000) = round(2.333) = 2
    const end = new Date('2024-01-01T00:02:20Z');
    expect(calculateDuration(start, end)).toBe(2);
  });
});


describe('generateFallbackConclusions', () => {
  function makeMessage(content: string, senderAlias: 1 | 2 | 3 | 4 | 5 = 1, processingType: 'transformed' | 'rewritten' | 'filtered' = 'transformed'): ProcessedMessage {
    return {
      content,
      senderAlias,
      processingType,
      timestamp: new Date(),
    };
  }

  it('should return exactly 5 conclusions', () => {
    const messages: ProcessedMessage[] = [
      makeMessage('הנושא הזה מעניין מאוד ודורש חשיבה מעמיקה', 1),
      makeMessage('הנושא הזה מעניין ויש לבחון אותו מנקודות שונות', 2),
      makeMessage('חשיבה מעמיקה היא המפתח להבנת הנושא', 3),
      makeMessage('צריך לבחון את הנושא מכמה זוויות שונות', 4),
      makeMessage('אני מסכים שהנושא דורש חשיבה מעמיקה וניתוח', 5),
    ];

    const conclusions = generateFallbackConclusions(messages);
    expect(conclusions).toHaveLength(5);
  });

  it('should return 5 padding conclusions for empty messages array', () => {
    const conclusions = generateFallbackConclusions([]);
    expect(conclusions).toHaveLength(5);
    expect(conclusions.every(c => c === 'לא נמצאו מספיק נתונים ליצירת מסקנה נוספת')).toBe(true);
  });

  it('should exclude filtered messages from analysis', () => {
    const messages: ProcessedMessage[] = [
      makeMessage('תוכן מסונן', 1, 'filtered'),
      makeMessage('תוכן מסונן נוסף', 2, 'filtered'),
    ];

    const conclusions = generateFallbackConclusions(messages);
    expect(conclusions).toHaveLength(5);
    expect(conclusions.every(c => c === 'לא נמצאו מספיק נתונים ליצירת מסקנה נוספת')).toBe(true);
  });

  it('should return all non-empty string conclusions', () => {
    const messages: ProcessedMessage[] = [
      makeMessage('הגישה הטכנולוגית מציעה פתרונות חדשניים לבעיות מורכבות', 1),
      makeMessage('הטכנולוגיה משנה את האופן בו אנו חושבים על פתרונות', 2),
      makeMessage('פתרונות טכנולוגיים דורשים חשיבה מחודשת', 3),
    ];

    const conclusions = generateFallbackConclusions(messages);
    expect(conclusions).toHaveLength(5);
    conclusions.forEach(c => {
      expect(typeof c).toBe('string');
      expect(c.length).toBeGreaterThan(0);
    });
  });

  it('should mention top keyword frequency in first conclusion', () => {
    const messages: ProcessedMessage[] = [
      makeMessage('הטכנולוגיה משנה הכל', 1),
      makeMessage('הטכנולוגיה מתקדמת מהר', 2),
      makeMessage('הטכנולוגיה חשובה מאוד', 3),
      makeMessage('בעידן הטכנולוגיה הנוכחי', 4),
    ];

    const conclusions = generateFallbackConclusions(messages);
    // The most frequent keyword should be mentioned
    expect(conclusions[0]).toContain('הטכנולוגיה');
  });

  it('should report correct participant count', () => {
    const messages: ProcessedMessage[] = [
      makeMessage('נקודה ראשונה בנושא חשוב', 1),
      makeMessage('נקודה שנייה בנושא חשוב', 2),
      makeMessage('נקודה שלישית בנושא חשוב', 3),
    ];

    const conclusions = generateFallbackConclusions(messages);
    // Should mention 3 participants
    const participantConclusion = conclusions.find(c => c.includes('משתתפים'));
    expect(participantConclusion).toBeDefined();
    expect(participantConclusion).toContain('3');
  });

  it('should pad with generic statement when not enough content for 5 conclusions', () => {
    const messages: ProcessedMessage[] = [
      makeMessage('נקודה אחת קצרה', 1),
    ];

    const conclusions = generateFallbackConclusions(messages);
    expect(conclusions).toHaveLength(5);
    const paddingCount = conclusions.filter(
      c => c === 'לא נמצאו מספיק נתונים ליצירת מסקנה נוספת'
    ).length;
    expect(paddingCount).toBeGreaterThan(0);
  });

  it('should detect recurring patterns when the same phrase appears multiple times', () => {
    const messages: ProcessedMessage[] = [
      makeMessage('הגישה החדשה לנושא', 1),
      makeMessage('הגישה החדשה לנושא מעניינת', 2),
      makeMessage('אני חושב שהגישה החדשה לנושא נכונה', 3),
      makeMessage('צריך לבחון את הגישה', 4),
    ];

    const conclusions = generateFallbackConclusions(messages);
    // Should find the recurring pattern "הגישה החדשה לנושא"
    const patternConclusion = conclusions.find(c => c.includes('ביטוי חוזר'));
    expect(patternConclusion).toBeDefined();
  });
});


describe('generateConclusions', () => {
  const mockSystemPrompt: SystemPrompt = {
    clauses: [
      { content: 'דיון על השפעת AI על שוק העבודה' },
      { content: 'התמקדות בהיבטים כלכליים וחברתיים' },
    ],
  };

  const mockMessages: ProcessedMessage[] = [
    { content: 'AI משנה את שוק העבודה באופן מהותי', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    { content: 'יש צורך בהכשרה מחדש של עובדים', senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
    { content: 'ההשפעה הכלכלית תהיה משמעותית בטווח הקצר', senderAlias: 3, processingType: 'transformed', timestamp: new Date() },
    { content: 'מדיניות ממשלתית נדרשת לתמיכה במעבר', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    { content: 'תחומים יצירתיים פחות מושפעים', senderAlias: 4, processingType: 'rewritten', timestamp: new Date() },
  ];

  beforeEach(() => {
    mockOllamaChat.mockClear();
  });

  it('should return exactly 5 conclusions from a numbered AI response', async () => {
    mockOllamaChat.mockResolvedValue(
      '1. AI משנה את שוק העבודה בצורה מהותית ומשפיע על מגוון רחב של תחומי תעסוקה.\n' +
      '2. קיים צורך דחוף בהכשרה מחדש של עובדים כדי להתאים לדרישות השוק המשתנה.\n' +
      '3. ההשפעה הכלכלית של AI תורגש באופן משמעותי כבר בטווח הקצר.\n' +
      '4. מדיניות ממשלתית פעילה נדרשת כדי לתמוך בעובדים במעבר לתפקידים חדשים.\n' +
      '5. תחומים יצירתיים מציגים עמידות גבוהה יותר בפני אוטומציה מונעת AI.'
    );

    const result = await generateConclusions(mockMessages, mockSystemPrompt);

    expect(result).toHaveLength(5);
    expect(result[0]).toContain('AI משנה את שוק העבודה');
    expect(result[4]).toContain('תחומים יצירתיים');
  });

  it('should call ollamaChat with proper system and user messages', async () => {
    mockOllamaChat.mockResolvedValue(
      '1. מסקנה ראשונה על הנושא.\n' +
      '2. מסקנה שנייה חשובה.\n' +
      '3. מסקנה שלישית מבוססת נתונים.\n' +
      '4. מסקנה רביעית על ההשלכות.\n' +
      '5. מסקנה חמישית מסכמת.'
    );

    await generateConclusions(mockMessages, mockSystemPrompt);

    expect(mockOllamaChat).toHaveBeenCalledTimes(1);
    const [systemMsg, userMsg] = mockOllamaChat.mock.calls[0];
    // System message should include instructions about 5 conclusions and Hebrew
    expect(systemMsg).toContain('5');
    expect(systemMsg).toContain('עברית');
    // System message should include system prompt context
    expect(systemMsg).toContain('AI על שוק העבודה');
    // User message should include the discussion messages
    expect(userMsg).toContain('AI משנה את שוק העבודה');
    expect(userMsg).toContain('משתתף 1');
  });

  it('should prefer baseline assumptions from room creation over system prompt clauses', async () => {
    mockOllamaChat.mockResolvedValue(
      '1. מסקנה 1.\n2. מסקנה 2.\n3. מסקנה 3.\n4. מסקנה 4.\n5. מסקנה 5.'
    );

    const baseline = ['הנחת יסוד מהמשתמש בלבד'];
    await generateConclusions(mockMessages, mockSystemPrompt, baseline);

    const [systemMsg] = mockOllamaChat.mock.calls[0];
    expect(systemMsg).toContain('הנחת יסוד מהמשתמש בלבד');
    expect(systemMsg).not.toContain('AI על שוק העבודה');
  });

  it('should use temperature 0 for deterministic output', async () => {
    mockOllamaChat.mockResolvedValue(
      '1. מסקנה 1.\n2. מסקנה 2.\n3. מסקנה 3.\n4. מסקנה 4.\n5. מסקנה 5.'
    );

    await generateConclusions(mockMessages, mockSystemPrompt);

    expect(mockOllamaChat).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      { temperature: 0 }
    );
  });

  it('should throw when AI returns fewer than 5 parseable conclusions', async () => {
    mockOllamaChat.mockResolvedValue(
      '1. מסקנה ראשונה בלבד.\n2. מסקנה שנייה.'
    );

    await expect(
      generateConclusions(mockMessages, mockSystemPrompt)
    ).rejects.toThrow('Expected 5 conclusions');
  });

  it('should throw when Ollama is unavailable (connection error)', async () => {
    mockOllamaChat.mockRejectedValue(new Error('fetch failed'));

    await expect(
      generateConclusions(mockMessages, mockSystemPrompt)
    ).rejects.toThrow('fetch failed');
  });

  it('should throw on timeout when AI call exceeds 30 seconds', async () => {
    // Simulate a call that never resolves within 30s
    mockOllamaChat.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 60_000))
    );

    await expect(
      generateConclusions(mockMessages, mockSystemPrompt)
    ).rejects.toThrow('timed out');
  }, 35_000);

  it('should parse conclusions with parenthesis-style numbering', async () => {
    mockOllamaChat.mockResolvedValue(
      '1) מסקנה ראשונה.\n' +
      '2) מסקנה שנייה.\n' +
      '3) מסקנה שלישית.\n' +
      '4) מסקנה רביעית.\n' +
      '5) מסקנה חמישית.'
    );

    const result = await generateConclusions(mockMessages, mockSystemPrompt);
    expect(result).toHaveLength(5);
    expect(result[0]).toBe('מסקנה ראשונה.');
  });

  it('should handle AI response with extra whitespace and blank lines', async () => {
    mockOllamaChat.mockResolvedValue(
      '\n\n1. מסקנה ראשונה.\n\n' +
      '2. מסקנה שנייה.\n' +
      '3. מסקנה שלישית.\n\n\n' +
      '4. מסקנה רביעית.\n' +
      '5. מסקנה חמישית.\n\n'
    );

    const result = await generateConclusions(mockMessages, mockSystemPrompt);
    expect(result).toHaveLength(5);
    result.forEach((c) => expect(c.length).toBeGreaterThan(0));
  });

  it('should include noise filtering instructions in the system prompt', async () => {
    mockOllamaChat.mockResolvedValue(
      '1. מסקנה 1.\n2. מסקנה 2.\n3. מסקנה 3.\n4. מסקנה 4.\n5. מסקנה 5.'
    );

    await generateConclusions(mockMessages, mockSystemPrompt);

    const [systemMsg] = mockOllamaChat.mock.calls[0];
    // Should instruct to filter noise
    expect(systemMsg).toContain('סנן');
    expect(systemMsg).toContain('רעש');
  });

  it('should return each conclusion as non-empty string', async () => {
    mockOllamaChat.mockResolvedValue(
      '1. מסקנה ראשונה מפורטת על הנושא.\n' +
      '2. מסקנה שנייה עם נתונים תומכים.\n' +
      '3. מסקנה שלישית על השלכות עתידיות.\n' +
      '4. מסקנה רביעית בנוגע למדיניות.\n' +
      '5. מסקנה חמישית על מגמות שוק.'
    );

    const result = await generateConclusions(mockMessages, mockSystemPrompt);

    expect(result).toHaveLength(5);
    result.forEach((conclusion) => {
      expect(typeof conclusion).toBe('string');
      expect(conclusion.trim().length).toBeGreaterThan(0);
    });
  });
});
