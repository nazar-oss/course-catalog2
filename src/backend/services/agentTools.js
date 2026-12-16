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
      {
        type: 'function',
        function: {
          name: 'create_course',
          description:
            'Creates a new course or club in the catalog. Title (name) is required, description must not exceed 500 characters, and schedule specifies days and hours.',
          parameters: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
                description: 'Course or club title (required)',
              },
              description: {
                type: 'string',
                description: 'Course description (optional, max 500 characters)',
              },
              schedule: {
                type: 'string',
                description: 'Schedule of classes, e.g., Субота, 12:00–14:00',
              },
            },
            required: ['name', 'description', 'schedule'],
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

  async createCourseAsync(name, description, schedule) {
    const rawName = typeof name === 'string' ? name.trim() : '';
    this.actions.push(`create_course(${rawName || 'empty'})`);

    const { courseInput, errorMessage } = this.validateCourseInput({
      name: typeof name === 'string' ? name : '',
      description: typeof description === 'string' ? description : '',
      schedule: typeof schedule === 'string' ? schedule : '',
    });

    if (!courseInput) {
      return `Error: ${errorMessage}`;
    }

    const createdCourse = await this.updateCourses((courses) => {
      const now = new Date().toISOString();
      const newCourse = {
        id: courses.reduce((maxId, c) => Math.max(maxId, Number(c.id) || 0), 0) + 1,
        ...courseInput,
        created_at: now,
        updated_at: now,
      };
      return { updatedCourses: [...courses, newCourse], result: newCourse };
    });

    await this.vectorStore.upsertCourseAsync(createdCourse, this.embeddingService).catch((err) => {
      console.error('Vector index upsert from agent failed:', err.message);
    });

    return `Created course "${createdCourse.name}" with id=${createdCourse.id} (schedule: ${createdCourse.schedule || 'not specified'}).`;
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
      case 'create_course':
        return await this.createCourseAsync(args.name, args.description, args.schedule);
      default:
        return `Error: unknown tool "${name}".`;
    }
  }
}