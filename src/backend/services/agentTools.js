export class AgentTools {
  constructor({ embeddingService, vectorStore, readCourses, updateCourses, validateCourseInput } = {}) {
    this.embeddingService = embeddingService;
    this.vectorStore = vectorStore;
    this.readCourses = readCourses;
    this.updateCourses = updateCourses;
    this.validateCourseInput = validateCourseInput;
    this.actions = [];
  }

  getToolDefinitions() {
    return [
      {
        type: 'function',
        function: {
          name: 'get_today',
          description: "Returns today's date in the format yyyy-MM-dd.",
          parameters: {
            type: 'object',
            properties: {},
            required: [],
          },
        },
      },
    ];
  }

  getToday() {
    const today = new Date().toISOString().slice(0, 10);
    this.actions.push(`get_today() -> ${today}`);
    return today;
  }

  async executeToolAsync(name, rawArgs) {
    let args = rawArgs;
    if (typeof rawArgs === 'string') {
      try {
        args = rawArgs.trim() ? JSON.parse(rawArgs) : {};
      } catch {
        return 'Error: invalid JSON arguments.';
      }
    }
    args = args && typeof args === 'object' ? args : {};

    switch (name) {
      case 'get_today':
        return this.getToday();
      default:
        return `Error: unknown tool "${name}".`;
    }
  }
}