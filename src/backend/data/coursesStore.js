import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Course } from '../models/course.js';

const coursesFilePath = fileURLToPath(new URL('./courses.json', import.meta.url));
let updateQueue = Promise.resolve();

export async function readCourses() {
  const contents = await readFile(coursesFilePath, 'utf8');
  const courses = JSON.parse(contents);

  if (!Array.isArray(courses)) {
    throw new TypeError('Courses data must be a JSON array.');
  }

  return courses.map((course, index) => {
    if (course === null || typeof course !== 'object' || Array.isArray(course)) {
      throw new TypeError(`Course at index ${index} must be a JSON object.`);
    }

    return new Course(course);
  });
}

export async function writeCourses(courses) {
  if (!Array.isArray(courses)) {
    throw new TypeError('Courses must be provided as an array.');
  }

  const temporaryFilePath = `${coursesFilePath}.${randomUUID()}.tmp`;
  await writeFile(temporaryFilePath, `${JSON.stringify(courses, null, 2)}\n`, 'utf8');
  await rename(temporaryFilePath, coursesFilePath);
}

export function updateCourses(update) {
  const queuedUpdate = updateQueue.then(async () => {
    const courses = await readCourses();
    const { updatedCourses, result } = await update(courses);

    if (updatedCourses !== null) {
      await writeCourses(updatedCourses);
    }

    return result;
  });

  updateQueue = queuedUpdate.then(() => undefined, () => undefined);
  return queuedUpdate;
}
