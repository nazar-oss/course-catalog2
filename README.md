# CourseHub

Веб-застосунок для адміністраторів навчальних закладів та відвідувачів. Допомагає користувачам швидко знайти потрібний гурток або курс за розкладом та інтересами, а адміністраторам — зручно керувати каталогом і автоматизувати підготовку анонсів та відповіді на типові запитання.

## MVP features

- Додавання нового курсу із зазначенням назви, опису та розкладу
- Перегляд загального списку всіх доступних гуртків і курсів
- Редагування інформації про існуючий курс
- Видалення неактуального курсу з каталогу
- Генерація короткого привабливого анонсу курсу за його описом за допомогою AI (AI-1)
- Семантичний пошук по каталогу та RAG-помічник для відповідей на запитання відвідувачів (AI-2)

## AI features

- **AI-1 (реалізовано):** автоматична генерація заголовка (`headline`) та короткого анонсу курсу до 3 речень (`announcement`) українською мовою на основі його назви та опису (`POST /api/ai/announcement`) з можлистю редагування перед збереженням
- **AI-2 (реалізовано):** RAG-помічник (`POST /api/ai/ask`) та семантичний пошук (`GET /api/ai/search`), який векторизує описи й розклад гуртків (`embeddinggemma`, 768 вимірів), зберігає індекс у PostgreSQL (`pgvector`, HNSW) з автоматичною синхронізацією при CRUD-операціях та відповідає на запитання відвідувачів українською мовою виключно за даними каталогу з посиланнями на джерела (`[1]..[n]`)
- **AI-3 (planned):** розумний підбір курсу за інтересами відвідувача та автоматичне створення заявки на запис

## Technologies

- **Client:** React + Vite
- **Server:** Node.js / Express
- **Storage:** JSON file (`courses.json` для основного каталогу) + PostgreSQL 16 (`pgvector`, таблиця `record_embeddings` для векторного індексу)
- **Local AI (Ollama):** `qwen3:4b-instruct` (генерація анонсів та відповідей RAG), `embeddinggemma` (векторні embeddings)

## How to run

### 1. Локальна LLM та embeddings (Ollama)
Встановіть Ollama, завантажте обидві моделі та переконайтеся, що служба запущена на `http://localhost:11434`:

```bash
ollama pull qwen3:4b-instruct
ollama pull embeddinggemma
```

### 2. Векторна база даних PostgreSQL + `pgvector` (Docker)
Запустіть контейнер `ragdb` на порту `5433`:

```bash
docker run -d --name ragdb \
  -e POSTGRES_USER=rag \
  -e POSTGRES_PASSWORD=rag \
  -e POSTGRES_DB=ragdb \
  -p 5433:5432 \
  pgvector/pgvector:pg16
```

### 3. Налаштування змінних середовища (`src/backend/.env`)

```env
PORT=5000
OLLAMA_ENDPOINT=http://localhost:11434
OLLAMA_CHAT_MODEL=qwen3:4b-instruct
OLLAMA_EMBEDDING_MODEL=embeddinggemma
RAG_DATABASE_URL=postgresql://rag:rag@localhost:5433/ragdb
```

### 4. Backend (порт 5000)

```bash
cd src/backend
npm install
npm start
```

### 5. Frontend (порт 5173)

```bash
cd src/frontend
npm install
npm run dev
```

## AI-2 API Endpoints

- `GET /api/ai/embed-test?text=...` — перевірка генерації 768-вимірного вектора через `embeddinggemma`
- `GET /api/ai/search?q=...` — семантичний пошук найближчих гуртків у `pgvector` за косинусною відстанню
- `POST /api/ai/ask` — RAG-пошук по каталогу та генерація відповіді з посиланнями на джерела

## AI-агент та виклик інструментів (AI-3)

У застосунку реалізовано автономного координатора каталогу (`AgentService` + `AgentTools`) на базі локальної моделі `qwen3:4b-instruct` (Ollama) із підтримкою виклику інструментів (Tool Calling), обмеженням на кількість кроків (`MAX_ITERATIONS = 5`) та серверною валідацією дій.

### Доступні інструменти агента
* **`get_today()`** — повертає поточну дату у форматі `yyyy-MM-dd`.
* **`search_courses(query)`** — виконує семантичний пошук подібних гуртків у векторній базі `pgvector` перед створенням нових записів (захист від дублікатів).
* **`create_course(name, description?, schedule?)`** — створює новий гурток у каталозі з обов'язковою перевіркою вхідних даних через `validateCourseInput` та автоматичним оновленням векторного індексу `record_embeddings`.

### API-ендпоінт
* `POST /api/ai/agent` — приймає текстове завдання користувача (`{ "message": "..." }`), виконує цикл міркування та виклику функцій і повертає фінальну відповідь разом зі списком виконаних кроків (`actions`).