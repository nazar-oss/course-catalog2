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
      {
        type: 'function',
        function: {
          name: 'search_courses',
          description:
            'Finds courses and clubs similar to the query by meaning. Returns id, name, description, and schedule of matching courses.',
          parameters: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Topic, keyword, or schedule to search for in the course catalog',
              },
            },
            required: ['query'],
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

  async searchCoursesAsync(query) {
    const cleanQuery = typeof query === 'string' ? query.trim() : '';
    if (!cleanQuery) {
      return 'Error: search query is required.';
    }

    this.actions.push(`search_courses(${cleanQuery})`);
    const vector = await this.embeddingService.createAsync(cleanQuery);
    const matches = await this.vectorStore.searchSimilarAsync(vector, 5, 0.85);

    if (matches.length === 0) {
      return 'No matching courses found.';
    }

    return matches
      .map((item) => `id=${item.recordId}; ${item.content.replace(/\n/g, '; ')}`)
      .join('\n');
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
      case 'search_courses':
        return await this.searchCoursesAsync(args.query);
      default:
        return `Error: unknown tool "${name}".`;
    }
  }
}