import 'dotenv/config';
import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import cors from 'cors';
import express from 'express';
import { readCourses, updateCourses } from './data/coursesStore.js';
import { validateCourseInput } from './validation/courseInput.js';
import { AiService } from './services/aiService.js';
import { EmbeddingService } from './services/embeddingService.js';
import { VectorStore } from './services/vectorStore.js';
import { RagService } from './services/ragService.js';
import { AgentTools } from './services/agentTools.js';
import { AgentService } from './services/agentService.js';
import { EvalCase } from './eval/evalCase.js';

const AI3_SYSTEM_PROMPT = await fs.readFile(
  new URL('./prompts/ai3-system.txt', import.meta.url),
  'utf8',
);

const embeddingService = new EmbeddingService({
  endpoint: process.env.OLLAMA_ENDPOINT,
  model: process.env.OLLAMA_EMBEDDING_MODEL,
});

const aiService = new AiService({
  endpoint: process.env.OLLAMA_ENDPOINT,
  model: process.env.OLLAMA_CHAT_MODEL,
});

const vectorStore = new VectorStore({
  connectionString: process.env.RAG_DATABASE_URL,
});

const ragService = new RagService({
  endpoint: process.env.OLLAMA_ENDPOINT,
  chatModel: process.env.OLLAMA_CHAT_MODEL,
  embeddingService,
  vectorStore,
});

const agentService = new AgentService({
  endpoint: process.env.OLLAMA_ENDPOINT,
  chatModel: process.env.OLLAMA_CHAT_MODEL,
});

const app = express();
const port = Number(process.env.PORT || 5000);
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

app.use(cors());
app.use(express.json());

const aiRateLimitMap = new Map();
const AI_RATE_LIMIT = 10;
const AI_RATE_WINDOW_MS = 60_000;

function aiRateLimiter(request, response, next) {
  const key = request.ip || 'local';
  const now = Date.now();
  const entry = aiRateLimitMap.get(key);

  if (!entry || now - entry.windowStart > AI_RATE_WINDOW_MS) {
    aiRateLimitMap.set(key, { count: 1, windowStart: now });
    next();
    return;
  }

  if (entry.count >= AI_RATE_LIMIT) {
    response.status(429).json({
      message: 'Забагато запитів, спробуйте за хвилину.',
    });
    return;
  }

  entry.count += 1;
  next();
}

function logAiCall(feature, startedAt, result, status = 'ok') {
  const ms = Date.now() - startedAt;
  const inputTokens = result?.usage?.prompt_eval_count ?? result?.usage?.inputTokens ?? 'n/a';
  const outputTokens = result?.usage?.eval_count ?? result?.usage?.outputTokens ?? 'n/a';
  console.log(`AI ${feature}: ${ms} ms, input ${inputTokens} tokens, output ${outputTokens} tokens, status=${status}`);
}

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.get('/api/courses', async (_request, response, next) => {
  try {
    response.json(await readCourses());
  } catch (error) {
    next(error);
  }
});

function findCourseIndexById(courses, courseId) {
  return courses.findIndex((course) => String(course.id) === courseId);
}

function requireAdmin(request, response, next) {
  const expectedToken = process.env.ADMIN_API_TOKEN;
  if (!expectedToken) {
    next();
    return;
  }

  const authorization = request.get('authorization') || '';
  const match = authorization.match(/^Bearer ([^\s]+)$/i);
  if (!match) {
    response.status(401).json({ message: 'Потрібна авторизація адміністратора.' });
    return;
  }

  const provided = Buffer.from(match[1]);
  const expected = Buffer.from(expectedToken);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    response.status(401).json({ message: 'Потрібна авторизація адміністратора.' });
    return;
  }

  next();
}

app.post('/api/courses', requireAdmin, async (request, response, next) => {
  const { courseInput, errorMessage } = validateCourseInput(request.body);
  if (!courseInput) {
    response.status(400).json({ message: errorMessage });
    return;
  }

  try {
    const course = await updateCourses((courses) => {
      const now = new Date().toISOString();
      const newCourse = {
        id: courses.reduce((largestId, existingCourse) => Math.max(largestId, Number(existingCourse.id) || 0), 0) + 1,
        ...courseInput,
        created_at: now,
        updated_at: now,
      };

      return { updatedCourses: [...courses, newCourse], result: newCourse };
    });

    await vectorStore.upsertCourseAsync(course, embeddingService).catch((err) => {
      console.error('Vector index upsert failed:', err.message);
    });

    response.status(201).json(course);
  } catch (error) {
    next(error);
  }
});

app.put('/api/courses/:id', requireAdmin, async (request, response, next) => {
  const { courseInput, errorMessage } = validateCourseInput(request.body);
  if (!courseInput) {
    response.status(400).json({ message: errorMessage });
    return;
  }

  try {
    const updatedCourse = await updateCourses((courses) => {
      const courseIndex = findCourseIndexById(courses, request.params.id);
      if (courseIndex === -1) {
        return { updatedCourses: null, result: null };
      }

      const updatedCourse = {
        ...courses[courseIndex],
        ...courseInput,
        updated_at: new Date().toISOString(),
      };
      const updatedCourses = [...courses];
      updatedCourses[courseIndex] = updatedCourse;

      return { updatedCourses, result: updatedCourse };
    });

    if (!updatedCourse) {
      response.status(404).json({ message: 'Курс не знайдено.' });
      return;
    }

    await vectorStore.upsertCourseAsync(updatedCourse, embeddingService).catch((err) => {
      console.error('Vector index update failed:', err.message);
    });

    response.json(updatedCourse);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/courses/:id', requireAdmin, async (request, response, next) => {
  try {
    const deleted = await updateCourses((courses) => {
      const courseIndex = findCourseIndexById(courses, request.params.id);
      if (courseIndex === -1) {
        return { updatedCourses: null, result: false };
      }

      const remainingCourses = courses.filter((_course, index) => index !== courseIndex);
      return { updatedCourses: remainingCourses, result: true };
    });

    if (!deleted) {
      response.status(404).json({ message: 'Курс не знайдено.' });
      return;
    }

    await vectorStore.deleteCourseAsync(request.params.id).catch((err) => {
      console.error('Vector index delete failed:', err.message);
    });

    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post('/api/ai/announcement', aiRateLimiter, async (request, response) => {
  const name = typeof request.body?.name === 'string' ? request.body.name.trim() : '';
  const description = typeof request.body?.description === 'string' ? request.body.description.trim() : '';

  if (!name || !description) {
    response.status(400).json({
      message: 'Введіть назву та опис курсу перед генерацією анонсу.',
    });
    return;
  }

  if (description.length > 1000) {
    response.status(400).json({ message: 'Опис занадто довгий (максимум 1000 символів).' });
    return;
  }

  const startedAt = Date.now();
  try {
    const result = await aiService.generateCourseAnnouncementAsync(name, description);
    logAiCall('ai-1', startedAt, result, 'ok');
    response.json(result);
  } catch (error) {
    logAiCall('ai-1', startedAt, null, 'error');
    if (error.message === 'INSUFFICIENT_DATA') {
      response.status(422).json({
        message: 'Недостатньо інформації в описі курсу для створення анонсу. Доповніть опис.',
      });
      return;
    }

    if (
      error.message === 'INVALID_AI_JSON' ||
      error.message === 'INVALID_AI_SCHEMA' ||
      error.message === 'ANNOUNCEMENT_TOO_LONG'
    ) {
      response.status(502).json({
        message: 'Модель повернула некоректний формат відповіді. Спробуйте згенерувати ще раз.',
      });
      return;
    }

    response.status(503).json({
      message: 'AI-функція тимчасово недоступна, спробуйте пізніше',
    });
  }
});

app.get('/api/ai/embed-test', aiRateLimiter, async (request, response) => {
  try {
    const text = String(request.query.text || 'Робототехніка по суботах');
    const vector = await embeddingService.createAsync(text);
    response.json({
      model: embeddingService.model,
      dimensions: vector.length,
      preview: vector.slice(0, 5),
    });
  } catch (error) {
    response.status(503).json({ message: 'Помилка створення embedding', error: error.message });
  }
});

app.get('/api/ai/search', aiRateLimiter, async (request, response) => {
  const q = typeof request.query.q === 'string' ? request.query.q.trim() : '';
  if (!q) {
    response.status(400).json({ message: 'Вкажіть пошуковий запит у параметрі q.' });
    return;
  }

  try {
    const queryVector = await embeddingService.createAsync(q);
    const results = await vectorStore.searchSimilarAsync(queryVector, 5, 0.75);
    response.json({ query: q, count: results.length, results });
  } catch (error) {
    response.status(503).json({ message: 'Помилка векторного пошуку', error: error.message });
  }
});

app.post('/api/ai/ask', aiRateLimiter, async (request, response) => {
  const question = typeof request.body?.question === 'string' ? request.body.question.trim() : '';
  if (!question) {
    response.status(400).json({ message: 'Введіть запитання для пошуку по каталогу.' });
    return;
  }

  if (question.length > 1000) {
    response.status(400).json({ message: 'Запитання занадто довге (максимум 1000 символів).' });
    return;
  }

  const startedAt = Date.now();
  try {
    const courses = await readCourses();
    const result = await ragService.askAsync(question, courses);
    logAiCall('ai-2', startedAt, result, 'ok');
    response.json(result);
  } catch (error) {
    logAiCall('ai-2', startedAt, null, 'error');
    console.error('RAG ask failed:', error);
    response.status(503).json({
      message: 'AI-помічник тимчасово недоступний. Перевірте Ollama та PostgreSQL.',
      error: error.message,
    });
  }
});

app.post('/api/ai/agent', aiRateLimiter, async (request, response) => {
  const text = typeof request.body?.text === 'string' ? request.body.text.trim() : '';
  if (!text) {
    response.status(400).json({ message: 'Введіть завдання або запитання для AI-агента.' });
    return;
  }

  if (text.length > 1000) {
    response.status(400).json({ message: 'Запит занадто довгий (максимум 1000 символів).' });
    return;
  }

  const tools = new AgentTools({
    embeddingService,
    vectorStore,
    readCourses,
    updateCourses,
    validateCourseInput,
  });

  const startedAt = Date.now();
  try {
    const result = await agentService.runAsync(AI3_SYSTEM_PROMPT, text, tools);
    logAiCall('ai-3', startedAt, result, 'ok');
    response.json(result);
  } catch (error) {
    logAiCall('ai-3', startedAt, null, 'error');
    console.error('AI agent error:', error);
    response.status(503).json({
      message: 'Локальний AI-агент тимчасово недоступний. Перевірте Ollama та PostgreSQL.',
      error: error.message,
    });
  }
});

if (process.env.NODE_ENV !== 'production') {
  app.get('/api/ai/eval', async (_request, response) => {
    try {
      const evalPath = new URL('./eval/ai1-cases.json', import.meta.url);
      const rawCases = await fs.readFile(evalPath, 'utf8');
      const cases = JSON.parse(rawCases.replace(/^\uFEFF/, '')).map(
        (item) => new EvalCase(item),
      );

      const report = [];
      let passed = 0;

      for (const c of cases) {
        let ok = false;
        try {
          const r = await aiService.generateCourseAnnouncementAsync(c.name, c.input);
          const sentenceCount = (r.announcement || '')
            .split(/[.!?]+/)
            .map((s) => s.trim())
            .filter(Boolean).length;
          ok = Boolean(r.headline && r.headline.trim().length > 0 && sentenceCount <= 3);
        } catch {
          ok = false;
        }

        if (ok) passed += 1;
        report.push(`${ok ? 'PASS' : 'FAIL'} ${c.name}`);
      }

      report.push(`Pass rate: ${passed}/${cases.length}`);
      response.json(report);
    } catch (error) {
      response.status(500).json({ error: error.message || 'EVAL_FAILED' });
    }
  });
}

app.use((error, _request, response, _next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    response.status(400).json({ message: 'Надішліть коректні дані у форматі JSON.' });
    return;
  }

  console.error('Course API request failed:', error);
  response.status(500).json({ message: 'Не вдалося обробити запит. Спробуйте ще раз.' });
});

async function bootstrap() {
  try {
    const courses = await readCourses();
    const indexedCount = await vectorStore.reindexAllCoursesAsync(courses, embeddingService);
    console.log(`Indexed ${indexedCount} courses into record_embeddings (pgvector).`);
  } catch (error) {
    console.error('Initial vector indexing failed:', error.message);
  }

  const server = app.listen(port, () => {
    console.log(`CourseHub API listening on port ${port}`);
  });

  function shutDown() {
    server.close(async () => {
      await vectorStore.close();
      process.exit(0);
    });
  }

  process.on('SIGINT', shutDown);
  process.on('SIGTERM', shutDown);
}

bootstrap();