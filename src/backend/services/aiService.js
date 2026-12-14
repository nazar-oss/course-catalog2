import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const systemPromptPath = join(currentDirectory, '..', 'prompts', 'ai1-system.txt');

export class AiService {
  constructor({ endpoint, model } = {}) {
    this.endpoint = (endpoint || process.env.OLLAMA_ENDPOINT || 'http://localhost:11434').replace(/\/$/, '');
    this.model = model || process.env.OLLAMA_CHAT_MODEL || 'qwen3:4b-instruct';
    this.ai1Prompt = readFileSync(systemPromptPath, 'utf8');
  }

  async askAsync(instructions, userText) {
    const response = await fetch(`${this.endpoint}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(180_000),
      body: JSON.stringify({
        model: this.model,
        stream: false,
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: userText },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Ollama повернула статус ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    return data.message?.content ?? '';
  }

  async testAi1PromptAsync(userText) {
    return this.askAsync(this.ai1Prompt, userText);
  }
}