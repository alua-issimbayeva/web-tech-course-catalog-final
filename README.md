# Course Catalog

[![CI](https://github.com/alua-issimbayeva/web-tech-course-catalog-final/actions/workflows/ci.yml/badge.svg)](https://github.com/alua-issimbayeva/web-tech-course-catalog-final/actions/workflows/ci.yml)

A catalog of courses made of video lessons. Students browse the catalog, enroll,
watch lessons and track their progress, and an administrator manages courses and
uploads the videos. The backend is FastAPI (REST and GraphQL) on PostgreSQL, and the
frontend is Next.js. Both live in this repository and start together with Docker Compose.

## Start

Run these commands in Bash or Git Bash with Docker Compose v2.

```bash
cp .env.example .env
docker compose up --build --wait
docker compose exec -T -e API_URL=http://127.0.0.1:8000 -e WEB_URL=http://web:3000 api python - < check_all.py
```

The first command copies the settings, which already work for a local run. The second
builds the images, applies the migrations, loads the demo data and waits until every
service is healthy. The third checks the running stack (see [Checks](#checks)).

| What | Address |
|------|---------|
| Website | http://localhost:3000 |
| REST API and its documentation | http://localhost:8000/docs |
| GraphQL (GraphiQL in development) | http://localhost:8000/graphql |
| Public deployment | [Render site](https://course-catalog-final-web.onrender.com/) · deployed separately, version may differ |

Every demo lesson plays `api/seed/sample.mp4`, a 5-second test clip of about 25 KiB
kept in the repository. It was made with
`ffmpeg -f lavfi -i testsrc=duration=5:size=320x240:rate=15 -pix_fmt yuv420p sample.mp4`.
If the file is missing, the demo lessons stay drafts that only the administrator sees.

Stop with `docker compose down`. The database and the videos are kept in named volumes.
`docker compose down -v` deletes them too, and the next start loads the demo data again.

## Demo accounts

These exist only in development (`ENV=development`). In production the only account
is the administrator from `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and these passwords don't work.

| E-mail | Role | Password | What they have |
|--------|------|----------|----------------|
| admin@example.com | admin | admin-demo-password | manages courses and lessons |
| aigerim@example.com | student | aigerim-demo-pass | 3 courses, two lessons done in Modern Frontend |
| daniyar@example.com | student | daniyar-demo-pass | 2 courses |
| asel@example.com | student | asel-demo-password | 1 course |

Anyone can also register at http://localhost:3000/register.

## Similar courses and video resume

Open a course to see related courses ranked by their stored embeddings. The
list is available to guests and uses the existing index. When the index
has no matching courses, the page links back to the catalog.

As an enrolled student, pause an unfinished video, then open **My courses**
and choose **Continue from** to return to the saved time. The API stores
the position for each student and lesson separately from completion.
The container applies migration 0008 on startup.

## AI assistant

The **Assistant** page (signed-in users) gives course recommendations, answers
questions from the catalog and searches by meaning. `AI_MODE=mock`, the default,
needs no key and no network. Its answers are deterministic and its search
matches words.

To enable live answers, set AI_MODE=live in the API environment. Set
OPENAI_API_KEY, OPENAI_MODEL and OPENAI_EMBEDDING_MODEL to values supported
by your account. Set OPENAI_BASE_URL for an OpenAI-compatible provider.
The provider must support both chat completions and embeddings. Check your
provider's usage limits and pricing before sending requests. Use a test
query to tune SEARCH_MIN_SCORE for the embedding model.

Recreate the API with `docker compose up -d api`.

On start the API runs `reindex.py`, which computes the course embeddings for the
current model. The log line `reindex: N course embedding(s) updated` shows it
worked. Without a valid key the site keeps working, and the assistant says it's
unavailable. The key stays in `.env`, which git ignores, and never reaches the
browser. Run `check_all.py` in mock mode: its AI checks expect mock answers.

## Checks

`check_all.py` checks the running stack from outside, over HTTP, and uses `httpx` and `websockets`
(`pip install -r api/requirements-dev.txt`). It covers the access matrix of every
route, every error code, registration and the sign-in limit, injection and XSS probes,
CORS and security headers, lessons, video upload and Range delivery, progress, and the
number of SQL queries per request, the WebSocket channel and the AI routes (in mock
mode). Each line prints `ok` or `FAIL`, and the last line
says how many checks passed. The exit code is 0 only if all of them passed.

The script makes its own users (`check-…@example.test`) and courses and deletes the
courses at the end, so it can run any number of times. It never changes the demo data.

| Variable | Default |
|----------|---------|
| `API_URL` | http://127.0.0.1:8000 |
| `WEB_URL` | http://127.0.0.1:3000 |
| `MAX_VIDEO_MB` | 50 (must match the API) |

## Repository

| Folder | What is there |
|--------|---------------|
| `api/` | FastAPI: routes, GraphQL, the services layer, Alembic migrations, the seed ([api/README.md](api/README.md)) |
| `web/` | Next.js 16: pages, Server Actions, the session ([web/README.md](web/README.md)) |
| `docs/` | [proposal](docs/PROPOSAL.md), [architecture and decisions](docs/ARCHITECTURE.md), [demo script](docs/DEMO.md), [team and roles](docs/TEAM.md), [AI use](docs/AI_USE.md) |
| `check_all.py` | the end-to-end checks |
| `docker-compose.yml` | db (PostgreSQL 18 with pgvector), api, web |

All settings are listed with safe examples in [.env.example](.env.example).
