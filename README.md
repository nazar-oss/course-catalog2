# CourseHub

A full-stack web application for educational administrators and visitors. It helps users find courses and clubs by schedule and interests, and helps admins manage the catalog, generate announcements, and answer visitor questions with local AI.

![Main screen](docs/screenshots/main.png)
![RAG Search](docs/screenshots/ai-rag.png)
![AI Agent](docs/screenshots/ai-agent.png)

## Features

- Create, view, edit, and delete courses and clubs (name, description, schedule)
- **AI-1 (Announcements):** Generates a short headline and announcement (up to 3 sentences) in Ukrainian from a course description (`POST /api/ai/announcement`) with editing before saving
- **AI-2 (RAG & Semantic Search):** Vectorizes course descriptions and schedules with `embeddinggemma` (768-dim) into PostgreSQL `pgvector` (HNSW index), syncs automatically on CRUD, and answers visitor questions using only catalog data with source links `[1]..[n]` (`GET /api/ai/search`, `POST /api/ai/ask`)
- **AI-3 (AI Agent / Tool Calling):** Autonomous catalog agent (`POST /api/ai/agent`) powered by `qwen3:4b-instruct` with up to 5 reasoning steps (`MAX_ITERATIONS = 5`) and tools: `get_today()`, `search_courses(query)`, and `create_course(name, description?, schedule?)` with server-side validation

## Tech stack

- **Frontend:** React, Vite
- **Backend:** Node.js, Express
- **Storage:** JSON file (`courses.json` for catalog) + PostgreSQL 16 with `pgvector` (`record_embeddings` table)
- **Local AI (Ollama):** `qwen3:4b-instruct` (chat/announcements/agent), `embeddinggemma` (embeddings)
- **Infrastructure:** Docker

## How to run

### 1. Local LLM and embeddings (Ollama)

Install Ollama and pull both models (ensure Ollama is running on `http://localhost:11434`):

```bash
ollama pull qwen3:4b-instruct
ollama pull embeddinggemma
```

### 2. PostgreSQL + `pgvector` (Docker)

Start the `ragdb` container on port `5433`:

```bash
docker run -d --name ragdb \
  -e POSTGRES_USER=rag \
  -e POSTGRES_PASSWORD=rag \
  -e POSTGRES_DB=ragdb \
  -p 5433:5432 \
  pgvector/pgvector:pg16
```

### 3. Environment variables (`src/backend/.env`)

```env
PORT=5000
OLLAMA_ENDPOINT=http://localhost:11434
OLLAMA_CHAT_MODEL=qwen3:4b-instruct
OLLAMA_EMBEDDING_MODEL=embeddinggemma
RAG_DATABASE_URL=postgresql://<USER>:<PASSWORD>@localhost:5433/ragdb
```

### 4. Backend (port 5000)

```bash
cd src/backend
npm install
npm start
```

### 5. Frontend (port 5173)

```bash
cd src/frontend
npm install
npm run dev
```

## AI Reliability & Security

- **Resilience (HTTP 503):** Configured timeouts and retries; when Ollama is unavailable, AI endpoints return `503` while the core course catalog continues working
- **Rate Limiting & Input Cap (HTTP 429):** Input length is capped at 1000 characters, and `aiRateLimiter` limits AI requests to 10 req/min per IP
- **Structured Logging:** `logAiCall` records AI feature name (`ai-1`, `ai-2`, `ai-3`), latency (ms), token counts, and status without logging passwords or user text
- **Prompt Injection Protection:** User input is wrapped in delimiter tags, system prompts include `SECURITY:` rules, and `agentService.js` applies a server-side `BLOCKED_PATTERNS` filter
- **AI-1 Evaluation:** Automated eval endpoint (`GET /api/ai/eval`) running 5 test cases from `eval/ai1-cases.json` (pass rate logged in `docs/ai-log.md`)

## Tests

```bash
cd src/backend
npm test
```

*(You can also run the AI-1 evaluation suite via `GET /api/ai/eval` when the backend is running.)*

## What I learned

- How to integrate local LLMs (Ollama) with Node.js/Express and handle timeouts, retries, and graceful degradation
- How to implement semantic search and RAG using PostgreSQL `pgvector` and keep embeddings in sync with CRUD operations
- How to build a tool-calling AI agent with iteration limits, server-side input validation, and basic Prompt Injection defenses

## Author

Nazar Tsyhynka — [GitHub](https://github.com/nazar-oss) — [Portfolio](https://nazar-oss.github.io)