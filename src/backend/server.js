import cors from 'cors';
import express from 'express';
import { readCourses, writeCourses } from './data/coursesStore.js';

const app = express();
const port = Number(process.env.PORT || 5000);

app.use(cors());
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

app.post('/api/courses', async (request, response, next) => {
  const courseInput = validateCourseInput(request.body, response);
  if (!courseInput) {
    return;
  }

  try {
    const courses = await readCourses();
    const now = new Date().toISOString();
    const course = {
      id: courses.reduce((largestId, existingCourse) => Math.max(largestId, Number(existingCourse.id) || 0), 0) + 1,
      ...courseInput,
      created_at: now,
      updated_at: now,
    };

    await writeCourses([...courses, course]);
    response.status(201).json(course);
  } catch (error) {
    next(error);
  }
});

app.put('/api/courses/:id', async (request, response, next) => {
  const courseInput = validateCourseInput(request.body, response);
  if (!courseInput) {
    return;
  }

  try {
    const courses = await readCourses();
    const courseIndex = courses.findIndex((course) => String(course.id) === request.params.id);

    if (courseIndex === -1) {
      response.status(404).json({ message: 'Курс не знайдено.' });
      return;
    }

    const updatedCourse = {
      ...courses[courseIndex],
      ...courseInput,
      updated_at: new Date().toISOString(),
    };
    const updatedCourses = [...courses];
    updatedCourses[courseIndex] = updatedCourse;

    await writeCourses(updatedCourses);
    response.json(updatedCourse);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/courses/:id', async (request, response, next) => {
  try {
    const courses = await readCourses();
    const courseIndex = courses.findIndex((course) => String(course.id) === request.params.id);

    if (courseIndex === -1) {
      response.status(404).json({ message: 'Курс не знайдено.' });
      return;
    }

    const remainingCourses = courses.filter((_course, index) => index !== courseIndex);
    await writeCourses(remainingCourses);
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
