/**
 * Ollama Client — local AI model interface.
 * Replaces OpenAI with a self-hosted Ollama instance.
 * 
 * Endpoint: http://host.docker.internal:11434/api/chat (Docker)
 *           http://localhost:11434/api/chat (local dev)
 * Model: llama3:latest (configurable via OLLAMA_MODEL env)
 */

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3:latest';
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OllamaResponse {
  message: { role: string; content: string };
  done: boolean;
}

/**
 * Sends a chat completion request to Ollama.
 * Retries up to MAX_RETRIES times if connection fails (Ollama starting up).
 * 
 * @param systemPrompt - The system instruction
 * @param userMessage - The user's message
 * @param options - temperature and max response length
 * @returns The assistant's response text
 */
export async function ollamaChat(
  systemPrompt: string,
  userMessage: string,
  options: { temperature?: number } = {}
): Promise<string> {
  const messages: OllamaMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage },
  ];

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          messages,
          stream: false,
          options: {
            temperature: options.temperature ?? 0,
          },
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Ollama HTTP ${res.status}: ${text.slice(0, 100)}`);
      }

      const data = await res.json() as OllamaResponse;
      return data.message?.content?.trim() || '';
    } catch (err) {
      if (attempt === MAX_RETRIES) {
        console.error(`[Ollama] All ${MAX_RETRIES} retries failed`);
        throw err;
      }
      // Wait before retry (Ollama might still be starting)
      console.warn(`[Ollama] Attempt ${attempt} failed, retrying in ${RETRY_DELAY_MS}ms...`);
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }

  throw new Error('[Ollama] Unreachable');
}

/**
 * Health check — verifies Ollama is accessible.
 */
export async function checkOllamaHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}

export { OLLAMA_URL, OLLAMA_MODEL };
