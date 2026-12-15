export class EmbeddingService {
  constructor({ endpoint, model } = {}) {
    this.endpoint = (endpoint || process.env.OLLAMA_ENDPOINT || 'http://localhost:11434').replace(/\/$/, '');
    this.model = model || process.env.OLLAMA_EMBEDDING_MODEL || 'embeddinggemma';
  }

  async createAsync(text) {
    const cleanText = typeof text === 'string' ? text.trim() : '';
    if (!cleanText) {
      throw new Error('EMPTY_EMBEDDING_INPUT');
    }

    const response = await fetch(`${this.endpoint}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        input: cleanText,
      }),
      signal: AbortSignal.timeout(60_000),
    });

    if (!response.ok) {
      throw new Error(`OLLAMA_EMBED_HTTP_${response.status}`);
    }

    const data = await response.json();
    const vector = Array.isArray(data?.embeddings) ? data.embeddings[0] : data?.embedding;

    if (!Array.isArray(vector) || vector.length === 0) {
      throw new Error('INVALID_EMBEDDING_RESPONSE');
    }

    return vector;
  }
}