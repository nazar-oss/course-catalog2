import 'dotenv/config';
import { timingSafeEqual } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { readCourses, updateCourses } from './data/coursesStore.js';

const app = express();
const port = Number(process.env.PORT || 5000);
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
}));
app.use(express.json());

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

function validateCourseInput(body, response) {
  const { name, description = '', schedule = '' } = body ?? {};
  if (typeof name !== 'string' || name.trim().length === 0) {
    response.status(400).json({ message: 'Вкажіть назву курсу.' });
    return null;
  }

  if (typeof description !== 'string' || description.length > 500) {
    response.status(400).json({ message: 'Опис має містити не більше 500 символів.' });
    return null;
  }

  if (typeof schedule !== 'string') {
    response.status(400).json({ message: 'Вкажіть коректний розклад.' });
    return null;
  }

  return {
    name: name.trim(),
    description,
    schedule: schedule.trim(),
  };
}

function requireAdmin(request, response, next) {
  const expectedToken = process.env.ADMIN_API_TOKEN;
  if (!expectedToken) {
    response.status(503).json({ message: 'Адміністративний доступ не налаштовано.' });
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
  const courseInput = validateCourseInput(request.body, response);
  if (!courseInput) {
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
    response.status(201).json(course);
  } catch (error) {
    next(error);
  }
});

app.put('/api/courses/:id', requireAdmin, async (request, response, next) => {
  const courseInput = validateCourseInput(request.body, response);
  if (!courseInput) {
    return;
  }

  try {
    const updatedCourse = await updateCourses((courses) => {
      const courseIndex = courses.findIndex((course) => String(course.id) === request.params.id);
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

    response.json(updatedCourse);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/courses/:id', requireAdmin, async (request, response, next) => {
  try {
    const deleted = await updateCourses((courses) => {
      const courseIndex = courses.findIndex((course) => String(course.id) === request.params.id);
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

    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    response.status(400).json({ message: 'Надішліть коректні дані у форматі JSON.' });
    return;
  }

  console.error('Course API request failed:', error);
  response.status(500).json({ message: 'Не вдалося обробити запит. Спробуйте ще раз.' });
});

const server = app.listen(port, () => {
  console.log(`CourseHub API listening on port ${port}`);
});

function shutDown() {
  server.close(async () => {
    process.exit(0);
  });
}

process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);
