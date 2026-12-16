const MAX_ITERATIONS = 5;

export class AgentService {
  constructor({ endpoint, chatModel } = {}) {
    this.endpoint = (endpoint || process.env.OLLAMA_ENDPOINT || 'http://localhost:11434').replace(/\/$/, '');
    this.chatModel = chatModel || process.env.OLLAMA_CHAT_MODEL || 'qwen3:4b-instruct';
  }

  async runAsync(instructions, userText, agentTools) {
    const messages = [
      { role: 'system', content: instructions },
      { role: 'user', content: userText },
    ];
    const tools = agentTools.getToolDefinitions();

    for (let step = 0; step < MAX_ITERATIONS; step += 1) {
      const response = await fetch(`${this.endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(180_000),
        body: JSON.stringify({
          model: this.chatModel,
          stream: false,
          options: { temperature: 0.1 },
          messages,
          tools,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`OLLAMA_AGENT_HTTP_${response.status}: ${errText}`);
      }

      const data = await response.json();
      const assistantMessage = data?.message;
      if (!assistantMessage) {
        throw new Error('EMPTY_AGENT_MESSAGE');
      }

      messages.push(assistantMessage);

      const toolCalls = Array.isArray(assistantMessage.tool_calls) ? assistantMessage.tool_calls : [];
      if (toolCalls.length === 0) {
        return {
          answer: (assistantMessage.content || '').trim(),
          actions: agentTools.actions,
        };
      }

      for (const call of toolCalls) {
        const toolName = call?.function?.name;
        const toolArgs = call?.function?.arguments;
        const toolOutput = await agentTools.executeToolAsync(toolName, toolArgs);

        messages.push({
          role: 'tool',
          name: toolName,
          content: String(toolOutput),
        });
      }
    }

    return {
      answer: 'Досягнуто ліміт кроків агента (5 ітерацій). Спробуйте уточнити запит.',
      actions: agentTools.actions,
    };
  }
}