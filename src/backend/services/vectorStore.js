import pg from 'pg';

const { Pool } = pg;

export function formatCourseFragment(course) {
  return [
    `Назва курсу: ${course.name}`,
    `Опис: ${course.description || 'Опис відсутній'}`,
    `Розклад занять: ${course.schedule || 'Розклад уточнюється'}`,
  ].join('\n');
}

function toVectorLiteral(vector) {
  return `[${vector.map((value) => Number(value)).join(',')}]`;
}

export class VectorStore {
  constructor({ connectionString } = {}) {
    this.pool = new Pool({
      connectionString:
        connectionString ||
        process.env.RAG_DATABASE_URL ||
        'postgresql://postgres:postgres@localhost:5433/postgres',
    });
  }

  async ensureTableAsync() {
    await this.pool.query('CREATE EXTENSION IF NOT EXISTS vector;');
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS record_embeddings (
        record_id int PRIMARY KEY,
        content text NOT NULL,
        embedding vector(768) NOT NULL
      );
    `);
  }

  async upsertCourseAsync(course, embeddingService) {
    const content = formatCourseFragment(course);
    const vector = await embeddingService.createAsync(content);
    await this.pool.query(
      `
      INSERT INTO record_embeddings (record_id, content, embedding)
      VALUES ($1, $2, $3::vector)
      ON CONFLICT (record_id)
      DO UPDATE SET content = EXCLUDED.content, embedding = EXCLUDED.embedding;
      `,
      [Number(course.id), content, toVectorLiteral(vector)],
    );
  }

  async deleteCourseAsync(courseId) {
    await this.pool.query('DELETE FROM record_embeddings WHERE record_id = $1;', [Number(courseId)]);
  }

  async reindexAllCoursesAsync(courses, embeddingService) {
    await this.ensureTableAsync();
    const validIds = new Set(courses.map((c) => Number(c.id)));
    const existingResult = await this.pool.query('SELECT record_id FROM record_embeddings;');

    for (const row of existingResult.rows) {
      if (!validIds.has(Number(row.record_id))) {
        await this.deleteCourseAsync(row.record_id);
      }
    }

    for (const course of courses) {
      await this.upsertCourseAsync(course, embeddingService);
    }

    return courses.length;
  }

  async searchSimilarAsync(queryVector, limit = 5, maxDistance = 0.65) {
    const result = await this.pool.query(
      `
      SELECT
        record_id,
        content,
        (embedding <=> $1::vector) AS distance
      FROM record_embeddings
      WHERE (embedding <=> $1::vector) <= $2
      ORDER BY embedding <=> $1::vector ASC
      LIMIT $3;
      `,
      [toVectorLiteral(queryVector), maxDistance, limit],
    );

    return result.rows.map((row) => ({
      recordId: Number(row.record_id),
      content: row.content,
      distance: Number(row.distance),
    }));
  }

  async close() {
    await this.pool.end();
  }
}