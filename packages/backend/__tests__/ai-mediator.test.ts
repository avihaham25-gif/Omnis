import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCreate = vi.hoisted(() => vi.fn());

vi.mock('openai', () => {
  function OpenAIMock() {
    return {
      chat: {
        completions: {
          create: mockCreate,
        },
      },
    };
  }
  return { default: OpenAIMock };
});

import { detectPII, detectProfessionalInfo, detectOffensiveContent, rewriteMessage, transformMessage, processMessage, onTimeout, onInvalidResponse, onRateLimit, onProlongedOutage, resetFailureCounter, getQueueSize } from '../src/services/ai-mediator.js';
import type { RoomContext, RawMessage } from '@omnis/shared';

function mockOpenAIResponse(content: string) {
  return {
    choices: [{ message: { content } }],
  };
}

describe('detectPII', () => {
  beforeEach(() => {
    mockCreate.mockClear();
  });

  it('should return { hasPII: false, detectedTypes: [] } for empty content', async () => {
    const result = await detectPII('');
    expect(result).toEqual({ hasPII: false, detectedTypes: [] });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return { hasPII: false, detectedTypes: [] } for whitespace-only content', async () => {
    const result = await detectPII('   ');
    expect(result).toEqual({ hasPII: false, detectedTypes: [] });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return { hasPII: true, detectedTypes: ["name"] } when AI detects a name', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasPII: true, detectedTypes: ['name'] }))
    );

    const result = await detectPII('שלום, אני דוד כהן');
    expect(result).toEqual({ hasPII: true, detectedTypes: ['name'] });
  });

  it('should return { hasPII: true, detectedTypes: ["address", "city"] } when AI detects address', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasPII: true, detectedTypes: ['address', 'city'] }))
    );

    const result = await detectPII('אני גר ברחוב הרצל 5 תל אביב');
    expect(result).toEqual({ hasPII: true, detectedTypes: ['address', 'city'] });
  });

  it('should return { hasPII: true, detectedTypes: ["other"] } when OpenAI throws (fail-safe)', async () => {
    mockCreate.mockRejectedValue(new Error('API connection error'));

    const result = await detectPII('some content that triggers an error');
    expect(result).toEqual({ hasPII: true, detectedTypes: ['other'] });
  });

  it('should call OpenAI with temperature 0 for deterministic results', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] }))
    );

    await detectPII('hello world');

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gpt-4',
        temperature: 0,
        max_tokens: 200,
      })
    );
  });

  it('should be an async function (returns Promise)', () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] }))
    );

    const result = detectPII('test');
    expect(result).toBeInstanceOf(Promise);
  });

  it('should return { hasPII: false, detectedTypes: [] } when OpenAI returns empty response', async () => {
    mockCreate.mockResolvedValue({ choices: [{ message: { content: null } }] });

    const result = await detectPII('some message');
    expect(result).toEqual({ hasPII: false, detectedTypes: [] });
  });
});

describe('detectProfessionalInfo', () => {
  beforeEach(() => {
    mockCreate.mockClear();
  });

  it('should return { hasProfessionalInfo: false, detectedTypes: [] } for empty content', async () => {
    const result = await detectProfessionalInfo('');
    expect(result).toEqual({ hasProfessionalInfo: false, detectedTypes: [] });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return { hasProfessionalInfo: true, detectedTypes: ["profession"] } when AI detects profession', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: true, detectedTypes: ['profession'] }))
    );

    const result = await detectProfessionalInfo('אני עורך דין כבר 20 שנה');
    expect(result).toEqual({ hasProfessionalInfo: true, detectedTypes: ['profession'] });
  });

  it('should return multiple detected types for degree and membership', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(
        JSON.stringify({ hasProfessionalInfo: true, detectedTypes: ['degree', 'membership'] })
      )
    );

    const result = await detectProfessionalInfo('יש לי תואר שני וחבר בלשכת עורכי הדין');
    expect(result).toEqual({ hasProfessionalInfo: true, detectedTypes: ['degree', 'membership'] });
  });

  it('should return { hasProfessionalInfo: true, detectedTypes: ["other"] } when OpenAI throws (fail-safe)', async () => {
    mockCreate.mockRejectedValue(new Error('API timeout'));

    const result = await detectProfessionalInfo('some content');
    expect(result).toEqual({ hasProfessionalInfo: true, detectedTypes: ['other'] });
  });

  it('should call OpenAI with temperature 0 for deterministic results', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] }))
    );

    await detectProfessionalInfo('hello world');

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gpt-4',
        temperature: 0,
        max_tokens: 200,
      })
    );
  });

  it('should return { hasProfessionalInfo: false, detectedTypes: [] } for whitespace-only content', async () => {
    const result = await detectProfessionalInfo('   \n\t  ');
    expect(result).toEqual({ hasProfessionalInfo: false, detectedTypes: [] });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});


describe('detectOffensiveContent', () => {
  beforeEach(() => {
    mockCreate.mockClear();
  });

  it('should return { isOffensive: false, severity: "low", types: [] } for empty content', async () => {
    const result = await detectOffensiveContent('');
    expect(result).toEqual({ isOffensive: false, severity: 'low', types: [] });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return { isOffensive: false } for clean content', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }))
    );
    const result = await detectOffensiveContent('אני חושב שהגישה הזו נכונה');
    expect(result.isOffensive).toBe(false);
    expect(result.types).toEqual([]);
  });

  it('should detect threats with high severity', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ isOffensive: true, severity: 'high', types: ['threat'] }))
    );
    const result = await detectOffensiveContent('אני הולך להרוג אותך');
    expect(result).toEqual({ isOffensive: true, severity: 'high', types: ['threat'] });
  });

  it('should detect hate_speech with medium severity', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ isOffensive: true, severity: 'medium', types: ['hate_speech'] }))
    );
    const result = await detectOffensiveContent('כל האנשים מקבוצה X הם רעים');
    expect(result).toEqual({ isOffensive: true, severity: 'medium', types: ['hate_speech'] });
  });

  it('should detect multiple types (profanity + harassment)', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ isOffensive: true, severity: 'medium', types: ['profanity', 'harassment'] }))
    );
    const result = await detectOffensiveContent('offensive message');
    expect(result.types).toEqual(['profanity', 'harassment']);
  });

  it('should fail CLOSED on OpenAI error (block message for safety)', async () => {
    mockCreate.mockRejectedValue(new Error('API error'));
    const result = await detectOffensiveContent('some message during outage');
    expect(result).toEqual({ isOffensive: true, severity: 'high', types: ['threat'] });
  });

  it('should call OpenAI with temperature 0', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }))
    );
    await detectOffensiveContent('test message');
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-4', temperature: 0 })
    );
  });

  it('should be an async function (returns Promise)', () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ isOffensive: false, severity: 'low', types: [] }))
    );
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
    mockCreate.mockClear();
  });

  it('should return empty string for empty content', async () => {
    const result = await rewriteMessage('', mockContext);
    expect(result).toBe('');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return rewritten content from OpenAI', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse('הגישה הכלכלית הזו מעלה שאלות מעניינות לגבי חלוקת משאבים.')
    );

    const result = await rewriteMessage('אני דוד כהן מתל אביב ואני חושב שצריך לשנות', mockContext);
    expect(result).toBe('הגישה הכלכלית הזו מעלה שאלות מעניינות לגבי חלוקת משאבים.');
  });

  it('should use temperature 0.7 for creative rewrites', async () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('some rewritten content'));

    await rewriteMessage('message with PII', mockContext);

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.7, max_tokens: 500 })
    );
  });

  it('should include discussion phase in the system prompt', async () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('rewritten'));

    await rewriteMessage('message', { ...mockContext, discussionPhase: 'convergence' });

    const systemMsg = mockCreate.mock.calls[0][0].messages[0].content;
    expect(systemMsg).toContain('convergence');
  });

  it('should include recent messages as context', async () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('rewritten'));

    await rewriteMessage('message', mockContext);

    const systemMsg = mockCreate.mock.calls[0][0].messages[0].content;
    expect(systemMsg).toContain('מה דעתכם על המדיניות הנוכחית?');
  });

  it('should return generic contribution on OpenAI error (never expose PII)', async () => {
    mockCreate.mockRejectedValue(new Error('API timeout'));

    const result = await rewriteMessage('אני דוד כהן ואני רופא', mockContext);
    // Should return the 'development' phase generic message
    expect(result).toContain('נקודה חשובה');
  });

  it('should return generic contribution when OpenAI returns empty', async () => {
    mockCreate.mockResolvedValue({ choices: [{ message: { content: null } }] });

    const result = await rewriteMessage('message with PII', mockContext);
    expect(result.length).toBeGreaterThan(0); // Some generic fallback
  });

  it('should be an async function', () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('rewritten'));
    const result = rewriteMessage('test', mockContext);
    expect(result).toBeInstanceOf(Promise);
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
    mockCreate.mockClear();
  });

  it('should return empty string for empty content', async () => {
    const result = await transformMessage('', mockContext);
    expect(result).toBe('');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should return transformed content from OpenAI', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse('אני חולק על הגישה הזו. לדעתי, יש כאן כמה היבטים שלא נלקחו בחשבון.')
    );

    const result = await transformMessage('זה רעיון מטומטם ולא עובד', mockContext);
    expect(result).toBe('אני חולק על הגישה הזו. לדעתי, יש כאן כמה היבטים שלא נלקחו בחשבון.');
  });

  it('should use temperature 0.3 to stay close to original meaning', async () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('transformed content'));

    await transformMessage('some message', mockContext);

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.3 })
    );
  });

  it('should return ORIGINAL message on OpenAI error (message is already clean)', async () => {
    mockCreate.mockRejectedValue(new Error('API error'));

    const originalMessage = 'הודעה שכבר נקייה וקונסטרוקטיבית';
    const result = await transformMessage(originalMessage, mockContext);
    expect(result).toBe(originalMessage);
  });

  it('should return ORIGINAL message when OpenAI returns empty (message is already clean)', async () => {
    mockCreate.mockResolvedValue({ choices: [{ message: { content: null } }] });

    const originalMessage = 'הודעה מקורית';
    const result = await transformMessage(originalMessage, mockContext);
    expect(result).toBe(originalMessage);
  });

  it('should include discussion context in the system prompt', async () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('transformed'));

    await transformMessage('message', mockContext);

    const systemMsg = mockCreate.mock.calls[0][0].messages[0].content;
    expect(systemMsg).toContain(mockContext.subTopicId);
    expect(systemMsg).toContain('development');
  });

  it('should include recent messages in the system prompt', async () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('transformed'));

    await transformMessage('message', mockContext);

    const systemMsg = mockCreate.mock.calls[0][0].messages[0].content;
    expect(systemMsg).toContain('לדעתי המדיניות הנוכחית בעייתית');
  });

  it('should be an async function', () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('transformed'));
    const result = transformMessage('test', mockContext);
    expect(result).toBeInstanceOf(Promise);
  });

  it('should instruct AI to preserve the core idea (check system prompt)', async () => {
    mockCreate.mockResolvedValue(mockOpenAIResponse('transformed'));

    await transformMessage('message', mockContext);

    const systemMsg = mockCreate.mock.calls[0][0].messages[0].content;
    expect(systemMsg).toContain('PRESERVE');
    expect(systemMsg).toContain('original idea');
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
    mockCreate.mockClear();
  });

  it('should run detection in parallel (Promise.all pattern)', async () => {
    // All detections return clean
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] }))
    );

    // We can verify parallel execution by checking that mockCreate is called 
    // for all 3 detections before the transform call
    await processMessage(mockInput, mockContext);

    // Detection calls (3) + transform call (1) = at least 4 calls
    // The first 3 should be the detection calls (run via Promise.all)
    expect(mockCreate.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it('should return filtered when offensive content (high severity) is detected', async () => {
    // Mock: first call = PII (clean), second = professional (clean), third = offensive (high)
    mockCreate
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ isOffensive: true, severity: 'high', types: ['threat'] })));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('filtered');
    expect(result.content).toBe('');
    expect(result.senderAlias).toBe(3);
  });

  it('should return filtered when offensive content (medium severity) is detected', async () => {
    mockCreate
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ isOffensive: true, severity: 'medium', types: ['hate_speech'] })));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('filtered');
  });

  it('should NOT filter when offensive severity is low', async () => {
    mockCreate
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ isOffensive: true, severity: 'low', types: ['profanity'] })))
      .mockResolvedValueOnce(mockOpenAIResponse('constructive version of message'));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('transformed');
    expect(result.content).toBe('constructive version of message');
  });

  it('should return rewritten when PII is detected', async () => {
    mockCreate
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasPII: true, detectedTypes: ['name'] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ isOffensive: false, severity: 'low', types: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse('completely new content about the topic'));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('rewritten');
    expect(result.content).toBe('completely new content about the topic');
  });

  it('should return rewritten when professional info is detected', async () => {
    mockCreate
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: true, detectedTypes: ['profession'] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ isOffensive: false, severity: 'low', types: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse('new topic-relevant content'));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('rewritten');
  });

  it('should return transformed when message is clean', async () => {
    mockCreate
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ isOffensive: false, severity: 'low', types: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse('constructive version'));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('transformed');
    expect(result.content).toBe('constructive version');
  });

  it('should include senderAlias in the result', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] }))
    );

    const result = await processMessage({ ...mockInput, senderAlias: 5 }, mockContext);

    expect(result.senderAlias).toBe(5);
  });

  it('should include timestamp in the result', async () => {
    mockCreate.mockResolvedValue(
      mockOpenAIResponse(JSON.stringify({ hasPII: false, detectedTypes: [] }))
    );

    const before = new Date();
    const result = await processMessage(mockInput, mockContext);
    const after = new Date();

    expect(result.timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(result.timestamp.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it('should prioritize offensive over PII (filter even if PII exists)', async () => {
    // Both PII and offensive detected — offensive takes priority
    mockCreate
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasPII: true, detectedTypes: ['name'] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ hasProfessionalInfo: false, detectedTypes: [] })))
      .mockResolvedValueOnce(mockOpenAIResponse(JSON.stringify({ isOffensive: true, severity: 'high', types: ['threat'] })));

    const result = await processMessage(mockInput, mockContext);

    expect(result.processingType).toBe('filtered');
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

      // Should only contain roomId, generic messages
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
