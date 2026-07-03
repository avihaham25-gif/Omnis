import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockOllamaChat = vi.hoisted(() => vi.fn());

vi.mock('../src/services/ollama-client.js', () => ({
  ollamaChat: mockOllamaChat,
  checkOllamaHealth: vi.fn().mockResolvedValue(true),
  OLLAMA_URL: 'http://localhost:11434',
  OLLAMA_MODEL: 'llama3:latest',
}));

import { detectPII, detectProfessionalInfo, detectOffensiveContent, rewriteMessage, transformMessage, processMessage, applyHardcodedFilter, onTimeout, onInvalidResponse, onRateLimit, onProlongedOutage, resetFailureCounter, getQueueSize } from '../src/services/ai-mediator.js';
import type { RoomContext, RawMessage } from '@omnis/shared';

describe('detectPII', () => {
  beforeEach(() => {
    mockOllamaChat.mockClear();
  });

  it('should return { hasPII: false, detectedTypes: [] } for empty content', async () => {
    const result = await detectPII('');
    expect(result).toEqual({ hasPII: false, detectedTypes: [] });
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });

  it('should return { hasPII: false, detectedTypes: [] } for whitespace-only content', async () => {
    const result = await detectPII('   ');
    expect(result).toEqual({ hasPII: false, detectedTypes: [] });
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });

  it('should return { hasPII: true, detectedTypes: ["name"] } when AI detects a name', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ hasPII: true, detectedTypes: ['name'] }));

    const result = await detectPII('שלום, אני דוד כהן');
    expect(result).toEqual({ hasPII: true, detectedTypes: ['name'] });
  });

  it('should return { hasPII: true, detectedTypes: ["address", "city"] } when AI detects address', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ hasPII: true, detectedTypes: ['address', 'city'] }));

    const result = await detectPII('אני גר ברחוב הרצל 5 תל אביב');
    expect(result).toEqual({ hasPII: true, detectedTypes: ['address', 'city'] });
  });

  it('should return { hasPII: false, detectedTypes: [] } when Ollama throws (fail-open)', async () => {
    mockOllamaChat.mockRejectedValue(new Error('API connection error'));

    const result = await detectPII('some content that triggers an error');
    expect(result).toEqual({ hasPII: false, detectedTypes: [] });
  });

  it('should call Ollama with temperature 0 for deterministic results', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ hasPII: false, detectedTypes: [] }));

    await detectPII('hello world');

    expect(mockOllamaChat).toHaveBeenCalledWith(
      expect.any(String),
      'hello world',
      { temperature: 0 }
    );
  });

  it('should be an async function (returns Promise)', () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ hasPII: false, detectedTypes: [] }));

    const result = detectPII('test');
    expect(result).toBeInstanceOf(Promise);
  });

  it('should return { hasPII: false, detectedTypes: [] } when Ollama returns empty response', async () => {
    mockOllamaChat.mockResolvedValue('');

    const result = await detectPII('some message');
    expect(result).toEqual({ hasPII: false, detectedTypes: [] });
  });
});

describe('detectProfessionalInfo', () => {
  beforeEach(() => {
    mockOllamaChat.mockClear();
  });

  it('should return { hasProfessionalInfo: false, detectedTypes: [] } for empty content', async () => {
    const result = await detectProfessionalInfo('');
    expect(result).toEqual({ hasProfessionalInfo: false, detectedTypes: [] });
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });

  it('should return { hasProfessionalInfo: true, detectedTypes: ["profession"] } when AI detects profession', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ hasProfessionalInfo: true, detectedTypes: ['profession'] }));

    const result = await detectProfessionalInfo('אני עורך דין כבר 20 שנה');
    expect(result).toEqual({ hasProfessionalInfo: true, detectedTypes: ['profession'] });
  });

  it('should return multiple detected types for degree and membership', async () => {
    mockOllamaChat.mockResolvedValue(
      JSON.stringify({ hasProfessionalInfo: true, detectedTypes: ['degree', 'membership'] })
    );

    const result = await detectProfessionalInfo('יש לי תואר שני וחבר בלשכת עורכי הדין');
    expect(result).toEqual({ hasProfessionalInfo: true, detectedTypes: ['degree', 'membership'] });
  });

  it('should return { hasProfessionalInfo: false, detectedTypes: [] } when Ollama throws (fail-open)', async () => {
    mockOllamaChat.mockRejectedValue(new Error('API timeout'));

    const result = await detectProfessionalInfo('some content');
    expect(result).toEqual({ hasProfessionalInfo: false, detectedTypes: [] });
  });

  it('should call Ollama with temperature 0 for deterministic results', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }));

    await detectProfessionalInfo('hello world');

    expect(mockOllamaChat).toHaveBeenCalledWith(
      expect.any(String),
      'hello world',
      { temperature: 0 }
    );
  });

  it('should return { hasProfessionalInfo: false, detectedTypes: [] } for whitespace-only content', async () => {
    const result = await detectProfessionalInfo('   \n\t  ');
    expect(result).toEqual({ hasProfessionalInfo: false, detectedTypes: [] });
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });
});


describe('detectOffensiveContent', () => {
  beforeEach(() => {
    mockOllamaChat.mockClear();
  });

  it('should return { isOffensive: false, severity: "low", types: [] } for empty content', async () => {
    const result = await detectOffensiveContent('');
    expect(result).toEqual({ isOffensive: false, severity: 'low', types: [] });
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });

  it('should return { isOffensive: false } for clean content', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }));
    const result = await detectOffensiveContent('אני חושב שהגישה הזו נכונה');
    expect(result.isOffensive).toBe(false);
    expect(result.types).toEqual([]);
  });

  it('should detect threats with high severity', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ isOffensive: true, severity: 'high', types: ['threat'] }));
    const result = await detectOffensiveContent('אני הולך להרוג אותך');
    expect(result).toEqual({ isOffensive: true, severity: 'high', types: ['threat'] });
  });

  it('should detect hate_speech with medium severity', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ isOffensive: true, severity: 'medium', types: ['hate_speech'] }));
    const result = await detectOffensiveContent('כל האנשים מקבוצה X הם רעים');
    expect(result).toEqual({ isOffensive: true, severity: 'medium', types: ['hate_speech'] });
  });

  it('should detect multiple types (profanity + harassment)', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ isOffensive: true, severity: 'medium', types: ['profanity', 'harassment'] }));
    const result = await detectOffensiveContent('offensive message');
    expect(result.types).toEqual(['profanity', 'harassment']);
  });

  it('should return { isOffensive: false } when Ollama throws (fail-open)', async () => {
    mockOllamaChat.mockRejectedValue(new Error('API error'));
    const result = await detectOffensiveContent('some message during outage');
    expect(result).toEqual({ isOffensive: false, severity: 'low', types: [] });
  });

  it('should call Ollama with temperature 0', async () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }));
    await detectOffensiveContent('test message');
    expect(mockOllamaChat).toHaveBeenCalledWith(
      expect.any(String),
      'test message',
      { temperature: 0 }
    );
  });

  it('should be an async function (returns Promise)', () => {
    mockOllamaChat.mockResolvedValue(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }));
    const result = detectOffensiveContent('test');
    expect(result).toBeInstanceOf(Promise);
  });
});


describe('rewriteMessage', () => {
  const mockContext: RoomContext = {
    subTopicId: 'sub-topic-economy',
    systemPrompt: { clauses: [{ content: 'דיון על כלכלה' }] },
    recentMessages: [
      { content: 'מה דעתכם על המדיניות הנוכחית?', senderAlias: 1, processingType: 'transformed', timestamp: new Date() },
    ],
    discussionPhase: 'development',
  };

  beforeEach(() => {
    mockOllamaChat.mockClear();
  });

  it('should return empty string for empty content', async () => {
    const result = await rewriteMessage('', mockContext);
    expect(result).toBe('');
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });

  it('should return redacted content from Ollama (only PII parts removed)', async () => {
    mockOllamaChat.mockResolvedValue('אני [הוסר] ואני חושב שצריך לשנות');

    const result = await rewriteMessage('אני דוד כהן מתל אביב ואני חושב שצריך לשנות', mockContext);
    expect(result).toBe('אני [הוסר] ואני חושב שצריך לשנות');
  });

  it('should use temperature 0 for precise redaction', async () => {
    mockOllamaChat.mockResolvedValue('redacted content');

    await rewriteMessage('message with PII', mockContext);

    expect(mockOllamaChat).toHaveBeenCalledWith(
      expect.any(String),
      'message with PII',
      { temperature: 0 }
    );
  });

  it('should include the strict filter prompt', async () => {
    mockOllamaChat.mockResolvedValue('redacted');

    await rewriteMessage('message', mockContext);

    const systemPrompt = mockOllamaChat.mock.calls[0][0];
    expect(systemPrompt).toContain('[הוסר]');
    expect(systemPrompt).toContain('strict text filter');
  });

  it('should include city detection in prompt', async () => {
    mockOllamaChat.mockResolvedValue('אני גר ב[הוסר] ולדעתי הגישה נכונה');

    const result = await rewriteMessage('אני גר בהוד השרון ולדעתי הגישה נכונה', mockContext, undefined, { pii: true });
    expect(result).toBe('אני גר ב[הוסר] ולדעתי הגישה נכונה');
  });

  it('should detect age in math form', async () => {
    mockOllamaChat.mockResolvedValue('אני [הוסר] וחושב שזה רעיון חמוד');

    const result = await rewriteMessage('אני בן חמישים פחות חמש וחושב שזה רעיון חמוד', mockContext, undefined, { pii: true });
    expect(result).toBe('אני [הוסר] וחושב שזה רעיון חמוד');
  });

  it('should strip English preamble from Ollama response', async () => {
    mockOllamaChat.mockResolvedValue('Here is the redacted text:\nאני [הוסר] וחושב שזה נכון');

    const result = await rewriteMessage('אני דוד וחושב שזה נכון', mockContext, undefined, { pii: true });
    expect(result).toBe('אני [הוסר] וחושב שזה נכון');
  });

  it('should strip quotes wrapping from Ollama response', async () => {
    mockOllamaChat.mockResolvedValue('"אני [הוסר] וחושב שזה נכון"');

    const result = await rewriteMessage('אני דוד וחושב שזה נכון', mockContext, undefined, { pii: true });
    expect(result).toBe('אני [הוסר] וחושב שזה נכון');
  });

  it('should return original content on Ollama error (non-blocking)', async () => {
    mockOllamaChat.mockRejectedValue(new Error('API timeout'));

    const original = 'אני דוד כהן ואני רופא';
    const result = await rewriteMessage(original, mockContext);
    // NON-BLOCKING: on error, pass through original rather than blocking
    expect(result).toBe(original);
  });

  it('should return original content when Ollama returns empty (non-blocking)', async () => {
    mockOllamaChat.mockResolvedValue('');

    const original = 'message with PII';
    const result = await rewriteMessage(original, mockContext);
    // NON-BLOCKING: deliver original if AI returns nothing
    expect(result).toBe(original);
  });

  it('should be an async function', () => {
    mockOllamaChat.mockResolvedValue('redacted');
    const result = rewriteMessage('test', mockContext);
    expect(result).toBeInstanceOf(Promise);
  });

  it('should work with Hebrew messages (lang=he)', async () => {
    mockOllamaChat.mockResolvedValue('אני [הוסר] ולדעתי הגישה נכונה');

    const result = await rewriteMessage('אני דוד ולדעתי הגישה נכונה', mockContext, 'he');
    expect(result).toBe('אני [הוסר] ולדעתי הגישה נכונה');
  });

  it('should include offensive redaction in the filter prompt', async () => {
    mockOllamaChat.mockResolvedValue('הרעיון הזה [הוסר], אבל יש נקודה טובה');

    await rewriteMessage('הרעיון הזה מזעזע, אבל יש נקודה טובה', mockContext, undefined, { offensive: true });

    const systemPrompt = mockOllamaChat.mock.calls[0][0];
    expect(systemPrompt).toContain('Insults');
    expect(systemPrompt).toContain('Threats');
  });

  it('should handle both PII and offensive in one pass', async () => {
    mockOllamaChat.mockResolvedValue('בתור [הוסר], הרעיון [הוסר] אבל מעניין');

    await rewriteMessage('בתור רופא, הרעיון מטומטם אבל מעניין', mockContext, undefined, { pii: true, professional: true, offensive: true });

    const systemPrompt = mockOllamaChat.mock.calls[0][0];
    expect(systemPrompt).toContain('Personal details');
    expect(systemPrompt).toContain('Insults');
  });

  it('should never return [הודעה הוסרה] — non-blocking mode always delivers', async () => {
    mockOllamaChat.mockResolvedValue('[הוסר]');

    const result = await rewriteMessage('אני הולך להרוג אותך', mockContext, undefined, { offensive: true });
    // Even for entirely offensive messages, we deliver SOMETHING (the redacted marker)
    expect(result).toBe('[הוסר]');
    expect(result).not.toBe('[הודעה הוסרה]');
  });
});


describe('transformMessage', () => {
  const mockContext: RoomContext = {
    subTopicId: 'sub-topic-politics',
    systemPrompt: { clauses: [{ content: 'דיון על מדיניות' }] },
    recentMessages: [
      { content: 'לדעתי המדיניות הנוכחית בעייתית', senderAlias: 2, processingType: 'transformed', timestamp: new Date() },
    ],
    discussionPhase: 'development',
  };

  beforeEach(() => {
    mockOllamaChat.mockClear();
  });

  it('should return content AS-IS (filter-only mode, no transformation)', async () => {
    const originalMessage = 'זה רעיון מטומטם ולא עובד';
    const result = await transformMessage(originalMessage, mockContext);
    expect(result).toBe(originalMessage);
    // Should NOT call Ollama at all — no transformation
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });

  it('should return empty string for empty content', async () => {
    const result = await transformMessage('', mockContext);
    expect(result).toBe('');
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });

  it('should never call Ollama (pure pass-through)', async () => {
    await transformMessage('any message content', mockContext);
    expect(mockOllamaChat).not.toHaveBeenCalled();
  });

  it('should preserve Hebrew text exactly', async () => {
    const hebrewMessage = 'הנקודה שלי היא שצריך לחשוב אחרת על הנושא הזה';
    const result = await transformMessage(hebrewMessage, mockContext);
    expect(result).toBe(hebrewMessage);
  });

  it('should be an async function', () => {
    const result = transformMessage('test', mockContext);
    expect(result).toBeInstanceOf(Promise);
  });
});


describe('applyHardcodedFilter', () => {
  it('should replace known insults with [הוסר]', () => {
    const { filtered, wasModified } = applyHardcodedFilter('אתה מטומטם אבל יש לך נקודה');
    expect(filtered).toBe('אתה [הוסר] אבל יש לך נקודה');
    expect(wasModified).toBe(true);
  });

  it('should replace cities with [הוסר]', () => {
    const { filtered } = applyHardcodedFilter('אני גר בהוד השרון');
    expect(filtered).toContain('[הוסר]');
    expect(filtered).not.toContain('הוד השרון');
  });

  it('should replace age in digits', () => {
    const { filtered } = applyHardcodedFilter('אני בן 35 וחושב שזה נכון');
    expect(filtered).toContain('[הוסר]');
    expect(filtered).toContain('וחושב שזה נכון');
  });

  it('should replace professions', () => {
    const { filtered } = applyHardcodedFilter('בתור רופא, לדעתי הגישה נכונה');
    expect(filtered).toContain('[הוסר]');
    expect(filtered).toContain('לדעתי הגישה נכונה');
  });

  it('should NOT touch clean messages', () => {
    const { filtered, wasModified } = applyHardcodedFilter('רעיון חמוד, אהבתי את הגישה');
    expect(filtered).toBe('רעיון חמוד, אהבתי את הגישה');
    expect(wasModified).toBe(false);
  });

  it('should replace threats', () => {
    const { filtered } = applyHardcodedFilter('אני אשבור לך את הפנים');
    expect(filtered).toContain('[הוסר]');
  });

  it('should replace street addresses (רחוב + name + number)', () => {
    const { filtered } = applyHardcodedFilter('אני גר ברחוב הרצל 5');
    expect(filtered).toContain('[הוסר]');
    expect(filtered).not.toContain('הרצל');
  });

  it('should replace age expressed as math', () => {
    const { filtered } = applyHardcodedFilter('אני בן חמישים פחות חמש וחושב שזה נכון');
    expect(filtered).toContain('[הוסר]');
    expect(filtered).toContain('וחושב שזה נכון');
  });

  it('should replace age in compound Hebrew words', () => {
    const { filtered } = applyHardcodedFilter('אני בן שלושים וחמש');
    expect(filtered).toContain('[הוסר]');
  });
});


describe('processMessage', () => {
  const mockContext: RoomContext = {
    subTopicId: 'sub-topic-tech',
    systemPrompt: { clauses: [{ content: 'דיון על טכנולוגיה' }] },
    recentMessages: [],
    discussionPhase: 'development',
  };

  const mockInput: RawMessage = {
    content: 'test message content',
    roomId: 'room-1',
    senderAlias: 3,
  };

  beforeEach(() => {
    mockOllamaChat.mockClear();
    delete process.env.OMNIS_AI_PASSTHROUGH;
  });

  it('should run regex filter and AI detection, returning content as-is when clean', async () => {
    // All detections return clean
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }));

    const result = await processMessage(mockInput, mockContext);

    // Only 3 detection calls — NO transformation call (filter-only mode)
    expect(mockOllamaChat).toHaveBeenCalledTimes(3);
    expect(result.content).toBe('test message content');
    expect(result.processingType).toBe('transformed');
  });

  it('should surgically redact offensive content (high severity) — never block', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: true, severity: 'high', types: ['threat'] }))
      .mockResolvedValueOnce('[הוסר]'); // AI redacts the offensive parts

    const result = await processMessage(mockInput, mockContext);

    // NON-BLOCKING: message is always delivered, never filtered
    expect(result.processingType).toBe('rewritten');
    expect(result.content).toBe('[הוסר]');
    expect(result.senderAlias).toBe(3);
  });

  it('should surgically redact offensive parts when message has salvageable content', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: true, severity: 'medium', types: ['profanity'] }))
      .mockResolvedValueOnce('הרעיון הזה [הוסר] לגמרי, אבל יש נקודה טובה');

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('rewritten');
    expect(result.content).toBe('הרעיון הזה [הוסר] לגמרי, אבל יש נקודה טובה');
  });

  it('should never return processingType filtered — always deliver', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: true, severity: 'medium', types: ['hate_speech'] }))
      .mockResolvedValueOnce('[הוסר]');

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).not.toBe('filtered');
    expect(result.content.length).toBeGreaterThan(0);
  });

  it('should NOT filter when offensive severity is low — pass through as-is', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: true, severity: 'low', types: ['profanity'] }));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('transformed');
    // Filter-only: content returned unchanged (low severity is not flagged)
    expect(result.content).toBe('test message content');
  });

  it('should return rewritten (redacted) when PII is detected', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: true, detectedTypes: ['name'] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }))
      .mockResolvedValueOnce('אני [הוסר] ואני חושב על הנושא');

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('rewritten');
    expect(result.content).toBe('אני [הוסר] ואני חושב על הנושא');
  });

  it('should return rewritten when professional info is detected', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: true, detectedTypes: ['profession'] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }))
      .mockResolvedValueOnce('בתור [הוסר], אני חושב שזה נכון');

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('rewritten');
  });

  it('should return content as-is when message is clean (filter-only mode)', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('transformed');
    expect(result.content).toBe('test message content');
    // No 4th call — no transformation
    expect(mockOllamaChat).toHaveBeenCalledTimes(3);
  });

  it('should include senderAlias in the result', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }));

    const result = await processMessage({ ...mockInput, senderAlias: 5 }, mockContext);

    expect(result.senderAlias).toBe(5);
  });

  it('should include timestamp in the result', async () => {
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }));

    const before = new Date();
    const result = await processMessage(mockInput, mockContext);
    const after = new Date();

    expect(result.timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(result.timestamp.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it('should handle both offensive and PII together via surgical redaction — never block', async () => {
    // Both PII and offensive detected — both get redacted surgically, message still delivered
    mockOllamaChat
      .mockResolvedValueOnce(JSON.stringify({ hasPII: true, detectedTypes: ['name'] }))
      .mockResolvedValueOnce(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
      .mockResolvedValueOnce(JSON.stringify({ isOffensive: true, severity: 'high', types: ['threat'] }))
      .mockResolvedValueOnce('[הוסר]');

    const result = await processMessage(mockInput, mockContext);

    // NON-BLOCKING: never filtered, always delivered
    expect(result.processingType).toBe('rewritten');
    expect(result.content).toBe('[הוסר]');
  });

  it('should pass through as-is in PASSTHROUGH mode', async () => {
    process.env.OMNIS_AI_PASSTHROUGH = 'true';

    const result = await processMessage(mockInput, mockContext);

    expect(mockOllamaChat).not.toHaveBeenCalled();
    expect(result.content).toBe('test message content');
    expect(result.processingType).toBe('transformed');
  });
});


describe('Error Handling', () => {
  describe('onTimeout', () => {
    it('should return QueuedMessage with user notification in Hebrew', () => {
      const input: RawMessage = { content: 'secret message', roomId: 'room-1', senderAlias: 2 };
      const result = onTimeout(input);

      expect(result.userNotification).toContain('בעיבוד');
      expect(result.queuePosition).toBeGreaterThanOrEqual(1);
      expect(result.estimatedWaitSeconds).toBeGreaterThan(0);
      expect(result.messageId).toBeDefined();
    });

    it('should NOT include message content in the returned object', () => {
      const input: RawMessage = { content: 'top secret PII content', roomId: 'room-1', senderAlias: 3 };
      const result = onTimeout(input);

      const resultStr = JSON.stringify(result);
      expect(resultStr).not.toContain('top secret');
      expect(resultStr).not.toContain('PII content');
    });
  });

  describe('onInvalidResponse', () => {
    const mockInput: RawMessage = { content: 'test', roomId: 'room-1', senderAlias: 1 };
    const mockCtx: RoomContext = {
      subTopicId: 'sub-topic-1',
      systemPrompt: { clauses: [{ content: 'test' }] },
      recentMessages: [],
      discussionPhase: 'development',
    };

    it('should return null after MAX_RETRIES (3) exhausted', async () => {
      const result = await onInvalidResponse(mockInput, mockCtx, 4);
      expect(result).toBeNull();
    });

    it('should be an async function', () => {
      const result = onInvalidResponse(mockInput, mockCtx, 4);
      expect(result).toBeInstanceOf(Promise);
    });
  });

  describe('onRateLimit', () => {
    it('should return QueuedMessage with throttling notification', () => {
      resetFailureCounter();
      const input: RawMessage = { content: 'message', roomId: 'room-1', senderAlias: 4 };
      const result = onRateLimit(input);

      expect(result.userNotification).toContain('עמוסה');
      expect(result.queuePosition).toBeGreaterThanOrEqual(1);
    });

    it('should NOT include message content in the returned object', () => {
      resetFailureCounter();
      const input: RawMessage = { content: 'secret data here', roomId: 'room-1', senderAlias: 5 };
      const result = onRateLimit(input);

      const resultStr = JSON.stringify(result);
      expect(resultStr).not.toContain('secret data');
    });
  });

  describe('onProlongedOutage', () => {
    it('should return OutageNotification with Hebrew message', () => {
      const result = onProlongedOutage('room-123');

      expect(result.roomId).toBe('room-123');
      expect(result.message).toContain('אינו זמין');
      expect(result.severity).toBe('critical');
      expect(result.suggestedAction).toBeDefined();
    });

    it('should NOT include any user data in the notification', () => {
      const result = onProlongedOutage('room-123');
      const resultStr = JSON.stringify(result);

      expect(resultStr).not.toContain('session');
      expect(resultStr).not.toContain('token');
      expect(resultStr).not.toContain('alias');
    });
  });

  describe('resetFailureCounter', () => {
    it('should reset without throwing', () => {
      expect(() => resetFailureCounter()).not.toThrow();
    });
  });

  describe('getQueueSize', () => {
    it('should return a number', () => {
      expect(typeof getQueueSize()).toBe('number');
    });
  });
});
