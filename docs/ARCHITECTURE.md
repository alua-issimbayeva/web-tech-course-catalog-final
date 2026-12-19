# Architecture

This document covers how the course catalog is built and why. It has the
diagrams, the permission rules, the decisions with the options we rejected, and
the known limitations.

## System

```mermaid
flowchart LR
    browser["Browser"]
    subgraph web["web: Next.js 16 (port 3000)"]
        pages["Server Components<br/>and Server Actions"]
        handlers["Route Handlers<br/>/api/lessons/{id}/video<br/>/api/ws/ticket"]
        proxy["proxy.ts<br/>CSP nonce, early redirect"]
    end
    subgraph api["api: FastAPI (port 8000), one uvicorn process"]
        rest["REST + GraphQL"]
        ws["WebSocket /ws<br/>Hub of connections"]
        services["services.py<br/>assistant.py"]
    end
    db[("PostgreSQL 18<br/>+ pgvector")]
    videos[("volume videos<br/>VIDEO_DIR")]
    openai["OpenAI or Gemini<br/>(AI_MODE=live only)"]

    browser -- "pages, forms<br/>(session cookie)" --> web
    browser -- "public reads<br/>GET /courses" --> rest
    browser -- "ws://…/ws?ticket=" --> ws
    pages -- "Bearer JWT" --> rest
    handlers -- "Bearer JWT,<br/>streamed body" --> rest
    rest --> services
    services --> db
    services --> videos
    services -- "events after commit" --> ws
    services -. "embeddings, chat" .-> openai
```

- **The browser never holds the JWT.** It lives in the `session` cookie
  (httpOnly, SameSite=Lax, Secure over HTTPS). Only the Next.js server reads it
  and sends it to the API as `Authorization: Bearer`.
- **The browser calls the API directly only where no secret is involved:** the
  public catalog reads, a refresh after reconnecting, and the WebSocket with a
  one-time ticket.
- **services.py and assistant.py know nothing about HTTP.** REST and GraphQL
  both call them, and they raise `ServiceError` or `AccessDenied`. These become
  Problem Details (RFC 9457) for REST and `userErrors` for GraphQL.

## Data

```mermaid
erDiagram
    courses ||--o{ enrollments : "RESTRICT"
    students ||--o{ enrollments : "CASCADE"
    students ||--o| users : "SET NULL"
    courses ||--o{ lessons : "CASCADE"
    lessons ||--o{ lesson_progress : "CASCADE"
    students ||--o{ lesson_progress : "CASCADE"
    courses ||--o| course_embeddings : "CASCADE"
    students ||--o{ lesson_positions : "CASCADE"
    lessons ||--o{ lesson_positions : "CASCADE"

    courses {
        text id PK "slug"
        text title
        text description
        int credits
        bool is_elective
        int likes
        text level "beginner, intermediate, advanced"
    }
    students {
        bigint id PK
        text name
        text email UK
    }
    users {
        bigint id PK
        text email UK "lower case"
        text password_hash "Argon2id"
        text role "student, admin"
        bigint student_id FK "null for the admin"
    }
    enrollments {
        bigint id PK
        text course_id FK
        bigint student_id FK
        timestamptz enrolled_at
    }
    lessons {
        bigint id PK
        text course_id FK
        int position "order in the course"
        text title
        int duration_seconds
        bool is_preview
        text video_key UK "random UUID file name"
        text video_type "mp4, webm"
        bigint video_size
    }
    lesson_progress {
        bigint student_id PK
        bigint lesson_id PK
        timestamptz completed_at
    }
    course_embeddings {
        text course_id PK
        text model
        text content_hash "SHA-256 of the text"
        vector embedding "EMBEDDING_DIMENSIONS"
        timestamptz updated_at
    }
    lesson_positions {
        bigint student_id PK
        bigint lesson_id PK
        int position_seconds "0..21600, clamped to the lesson"
        timestamptz updated_at
    }
    rate_events {
        bigint id PK
        text key "login:email, ai:user"
        timestamptz created_at
    }
```

- Alembic migrations create every table. `alembic check` in CI makes sure the
  models and the migrations agree.
- A course with enrollments can't be deleted (`RESTRICT`, 409). Deleting a
  course removes its lessons, their files, its progress marks and its embedding.

## Permissions

Table 5.1 of the specification is the source. The API checks every row. The
frontend only decides what to show.

| Who | Can |
|-----|-----|
| guest | the catalog, a course, its lesson list (titles only), sign in, register |
| signed in | like, preview lessons, the assistant (`/ai/recommend`, `/ai/ask`, `/search`), a WebSocket ticket |
| student (owner) | enroll themselves, cancel their own enrollment, watch lessons of their courses, mark progress, see their own profile and enrollments |
| admin | everything above for any student, create, edit and delete courses and lessons, upload videos, see drafts and statistics |

`check_all.py` reads `/openapi.json` and confirms that every route outside its
`PUBLIC` list answers 401 to a guest. A new route without protection fails the
run.

### Routes of the extra features

The extra features are Similar courses and Resume where you left off.
docs/PROPOSAL.md says why we chose them. Changed routes are marked.

| Route | Access | Errors other than 401 |
|-------|--------|-----------------------|
| `GET /courses/{id}/similar?limit=4` | all (in `PUBLIC`) | 404 course-not-found; 422 |
| `PUT /lessons/{id}/position` | an enrolled student (admin and students who aren't enrolled: 403) | 403; 404 lesson-not-found; 422 |
| `GET /lessons/{id}` (changed) | as before; `positionSeconds` is the caller's own place only | as before |
| `GET /courses/{id}/progress`, GraphQL `Enrollment.progress` (changed) | as before; `resumeSeconds` is shown only to the owner, and the administrator gets 0 | as before |

Similar courses compares the course's stored vector with the others (cosine
similarity). It calls no model and doesn't count against the AI limit.
Courses scoring 0.1 or less are left out: in mock mode, scores that low come
from hash collisions, not from shared words.

## Decisions

Each decision is written as: what we chose, why, and what we rejected.

### 1. 403 rather than 404 for someone else's objects

- **Chosen:** routes marked "owner, admin" (a student's profile, enrollments,
  progress) answer 403 when the caller isn't the owner, and they do this even
  when the id doesn't exist (`services.require_student_access`). Public objects
  (courses, lessons) answer 404 when they're missing, because anyone may know
  they exist.
- **Why:** if "someone else's" gave 403 and "doesn't exist" gave 404, any
  student could list which student ids exist by trying them one by one. With
  one answer for both, the status code reveals nothing. 403 also tells an
  honest client exactly what happened: you're signed in, but this isn't yours.
- **Rejected:** 404 for both, which hides existence too but makes a missing
  permission look like a broken link and confuses debugging. Also rejected:
  separate 403 and 404, which leaks which ids exist.

### 2. The sign-in attempt counter lives in PostgreSQL

- **Chosen:** each failed sign-in adds a row to `rate_events` under the key
  `login:<e-mail>`. Five rows younger than 15 minutes lock the address (429 with
  `Retry-After`), and the check happens before the password is verified.
  Signing in successfully clears the key. Old rows are deleted whenever the key
  is touched. The AI limit (decision 5) uses the same table.
- **Why:** the counter survives a restart, and two API instances share it
  because they share the database. An attacker can't reset it by landing on
  another instance. It needs no extra service.
- **With two instances:** the count is correct, but the check and the insert
  aren't one transaction. Two parallel requests can both pass at count 4, so
  the real limit is "5 plus the number of requests in flight". If that matters,
  the fix is an advisory lock per key (`pg_advisory_xact_lock(hashtext(key))`)
  around the check and the insert.
- **What's wrong with limiting by e-mail alone:**
  - **Locking out someone else:** anyone who knows a student's address can
    lock that student out with five wrong passwords, and keep them out by
    repeating it every 15 minutes.
  - **Password spraying isn't slowed:** an attacker who tries one or two common
    passwords against many addresses never reaches five failures on any of
    them.

  The usual fix is a second limit per client IP (and per network) alongside the
  per-address one. A successful sign-in from a known device could also bypass
  the address lock. We kept the single per-address limit that the
  specification asks for and list both weaknesses under the known limitations.
- **Rejected:** a dictionary in process memory, which is lost on restart and
  counts separately per instance (an attacker gets N × 5 attempts). Also
  rejected: Redis, a correct and fast option, but one more service for a
  counter that sees a few writes a minute.

### 3. The WebSocket is opened with a one-time ticket, not the JWT

- **Chosen:**
  1. The page asks its own Route Handler `POST /api/ws/ticket`, which checks
     Origin and the session.
  2. The Route Handler calls `POST /ws/ticket` on the API with the JWT.
  3. The API returns a random 256-bit ticket that is valid for 30 seconds and
     works once.
  4. The browser opens `ws://…/ws?ticket=…`.
  5. Before accepting the connection, the API checks the Origin header against
     `FRONTEND_ORIGIN` (Cross-Site WebSocket Hijacking) and redeems the ticket.
     A failure closes the handshake with 403.
- **Why not the JWT in the address:** browsers can't set an `Authorization`
  header on a WebSocket, so the token would have to go in the URL. URLs are
  written to proxy and server access logs and to browser history, and they
  travel further than headers. A JWT there is valid for its whole lifetime and
  for every route. A logged ticket is already used up and was only ever good
  for opening one socket.
- **Rejected:**
  - A cookie on the API's domain: the API sits on another port (another
    origin), so it would need cross-site cookies and still has the CSWSH
    problem.
  - Sending the JWT as the first message: it works, but the server has to
    accept unauthenticated sockets and keep them open until the message
    arrives.
- **Other limits on the socket:**
  - at most 5 connections per user (close code 4429);
  - messages over 1 KiB, or anything other than `{"type":"ping"}`, close the
    socket with 1008;
  - events carry only ids and counters, never personal data.

### 4. Real-time broadcasting with two API instances

- **Chosen now:** one uvicorn process. `realtime.Hub` keeps the open sockets in
  memory. `services.py` publishes an event only after a successful commit, and
  the hub sends it to every socket. When the client reconnects (with backoff
  from 1 to 30 seconds), it fetches the course again, so nothing it missed while
  disconnected stays wrong.
- **What breaks with two instances:**
  - A like handled by instance A reaches only the sockets connected to A.
    Students connected to B see nothing until they reload.
  - Tickets are kept in memory too, so a ticket issued by A can't be redeemed
    on B.
- **How to fix it:** PostgreSQL `LISTEN/NOTIFY`, with no new service.
  1. After a commit, each service runs `NOTIFY course_events, '<json>'`. The
     payload fits easily within 8000 bytes because it carries only ids and
     counters.
  2. Every instance keeps one connection that runs `LISTEN course_events` and
     passes each notification to its own hub.
  3. Tickets move to a table with `expires_at`, and redeeming one becomes
     `DELETE … RETURNING`, which is atomic and single-use across instances.

  Redis pub/sub is the alternative at higher load. Instances would `PUBLISH`
  and `SUBSCRIBE` to one channel, and tickets would be `SET … EX 30` plus
  `GETDEL`.
- **Rejected for now:** several workers or instances. Multiple API instances
  are out of scope (section 2), and the entrypoint starts exactly one process.

### 5. Embeddings in pgvector, and where the search threshold came from

- **Chosen:**
  - **Storage:** `course_embeddings` in the same database, through the
    pgvector extension. Each course has one row holding the `model`, the
    `content_hash` (SHA-256 of the embedded text) and a
    `vector(EMBEDDING_DIMENSIONS)`, which is 256 by default.
  - **What gets embedded:** the title, description and level of the course.
  - **When:**
    - `python reindex.py` computes the missing and outdated vectors, meaning a
      different hash or a different model. The container runs it at every
      start and never fails the start because of it.
    - Saving a course refreshes its vector right away. If that fails, the save
      still stands, and the next reindex catches up.
  - **Search:** an exact cosine scan
    (`ORDER BY embedding <=> :query`), filtered to vectors of the current
    model, so mock and live vectors never mix.
- **Why:**
  - One database means one backup. A course deletion removes its vector by
    `ON DELETE CASCADE`, and search can join courses in SQL.
  - The catalog has tens of courses. An exact scan is fast at that size and
    never misses a result, so an index (HNSW or IVFFlat) would only add
    approximation. It becomes worth it around 10^5 rows.
  - The same 256 dimensions in mock and live let the column stay unchanged
    between modes. OpenAI shortens its vectors itself (`dimensions=256`). For
    another provider (Gemini gives 3072 numbers), the server keeps the first
    256 and normalizes them again. Both models are trained so that a shortened
    vector keeps the meaning.
- **Rejected:**
  - A separate vector database: one more service for a few dozen rows.
  - Vectors as a JSON array with cosine computed in Python: every search loads
    every vector.
  - A column in `courses`: the embedding has its own lifecycle (model,
    hash, recomputation).
- **AI limits:** `/ai/recommend`, `/ai/ask` and `/search` share one budget of
  10 requests a minute per user (`rate_events`, key `ai:<user id>`). Search
  counts too, because it embeds the query: in live mode, that call is a paid
  model call.

**The threshold depends on the model**, so it's a setting (`SEARCH_MIN_SCORE`):
0.3 in mock mode (the default in `.env.example`) and 0.66 in live mode with
Gemini (`gemini-embedding-001`, 256 numbers). Both values were chosen by running
queries against the demo catalog: related questions with a known right course,
and unrelated ones that should find nothing.

*Mock mode, 0.3.* "Best" is the top course and its score. "Highest other" is
the best score of any other course.

| Query | Best | Highest other |
|-------|------|---------------|
| which course teaches React | Modern Frontend 0.53 | 0.06 |
| I want to build REST APIs in Python | API Design 0.39, FastAPI 0.37 | 0.18 |
| machine learning | ML Foundations 0.57 | 0.06 |
| database sql | Relational Databases 0.34 | 0.12 |
| docker | DevOps with Docker 0.52 | 0.25 |
| cooking pasta | (none) | 0.09 |
| how to play guitar chords | (none) | 0.17 |
| marine biology of coral reefs | (none) | 0.13 |

- The correct course always scored 0.34 or more.
- Unrelated courses never scored more than 0.25. That score is noise: in the
  mock, two different words can hash to the same position.
- 0.3 sits between the two groups with a margin on each side.

In mock mode, a query has to share a word with the course (after stemming).
"How do I write SQL queries" finds nothing, because the database course never
says "SQL".

*Live mode with Gemini, 0.66.* Real embeddings match by meaning: the right
course came first for all 17 related questions, including ones that share no
word with it. But Gemini's scores sit close together: every course scores
between about 0.58 and 0.81 for any text, so the threshold has to be high and
the margin is small.

| Query | Top course and score |
|-------|---------------------|
| making pages usable for blind people | UX and Accessibility 0.764 |
| I want to build REST APIs in Python | Backend Foundations: FastAPI 0.774 |
| protecting a website from hackers | Web Security Essentials 0.712 |
| putting my app in a container and deploying it | DevOps with Docker and CI 0.691 |
| docker | DevOps with Docker and CI 0.665 |
| python api | Backend Foundations: FastAPI 0.612 (below the threshold) |
| Is there a course on Italian cooking? | Modern Frontend 0.634 (refused, correctly) |
| how to play guitar chords | HTML and CSS Basics 0.667 (let through, wrongly) |
| marine biology of coral reefs | HTML and CSS Basics 0.585 (refused, correctly) |

- At 0.66, 12 of 17 related questions pass. The misses score 0.61–0.65: two
  short keyword queries ("python api", "database sql"), "how do I write SQL
  queries" (the course never says "SQL"), and two phrasings at 0.65
  ("packaging an app into containers", "shipping my code to production
  automatically").
- 12 of 13 unrelated questions are refused, so `/ai/ask` answers "There are no
  suitable courses in the catalog" for them without a model call.
- A higher threshold (0.67) refuses all 13 unrelated questions but also loses
  "docker". A lower one (0.63) lets about half of the unrelated questions through.
- **Rejected:** a separate threshold for search and for answers (the
  specification asks for one). Also rejected: `gemini-embedding-2` with a task
  hint ("task: search result | query: …"). It ranked the right course first
  only 10 times out of 12 and didn't separate the scores better.

### 6. Video upload and delivery

- **Upload:**
  1. The browser sends `PUT /api/lessons/{id}/video` to a Next.js Route
     Handler, using XHR so it can show progress.
  2. The handler checks Origin, the session and `Content-Length` against
     `MAX_VIDEO_MB`.
  3. It streams the body on to the API (`duplex: "half"`) without holding it in
     memory.
  4. The API reads the first bytes to decide the format. It accepts only MP4
     (`ftyp`) and WebM (EBML) and ignores the file name and the client's
     Content-Type.
  5. It writes the file to `VIDEO_DIR` under a random UUID name, counting bytes
     as it goes: past the limit it stops and deletes the file (413).
  6. Only then does it update the lesson. The old file is deleted after the
     commit.
- **Why a Route Handler:**
  - A Server Action can't stream a large body (1 MB limit by default).
  - `proxy.ts` copies a request body into memory and truncates it, so its
    matcher leaves `/api/*` out.
  - The upload still goes through our own origin, so the API token never
    reaches the browser and CORS stays closed for writes.
- **Delivery:** the page plays `/api/lessons/{id}/video`. The Route Handler
  passes `Range` and `If-Range` to the API and streams the answer back
  unchanged (200, 206 with `Content-Range`, or 416). That makes seeking work
  without loading the whole file. The API checks permission on every request:
  admin, a preview lesson for a signed-in user, or an enrolled student. The
  video directory is never served as static files.
- **Where the files are:** the named volume `videos`. It survives
  `docker compose down`, and `down -v` empties it. The image creates the
  directory and gives it to the API user (uid 10001), so a new volume isn't
  owned by root.
- **With two instances:** a volume belongs to one host. An upload handled on
  host A is a 404 on host B. Two fixes:
  - A shared file system (NFS or EFS) mounted on every instance. This needs no
    code changes.
  - Object storage (S3 or R2). The API stores the object key, and delivery
    returns a short-lived presigned URL after the permission check. This takes
    the video traffic off the API and allows a CDN.
- **Rejected:**
  - Videos in PostgreSQL (`bytea`): this bloats backups and Range requests
    become awkward.
  - Serving `VIDEO_DIR` as static files: anyone with the link could watch.
  - A direct browser-to-API upload: the browser would need the JWT.

### 7. Sessions: a JWT in an httpOnly cookie, read only by Next.js

- **Chosen:**
  - Signing in through a Server Action puts the 15-minute JWT into an httpOnly
    cookie.
  - `verifySession()` in the data access layer calls `GET /me` on every
    render that needs the user. A deleted user or a changed role takes effect
    at once.
  - `proxy.ts` only redirects early when there's no cookie at all.
- **Why:** page scripts can't read the token (XSS can't steal it).
  SameSite=Lax plus Next.js's Origin check on Server Actions protects against
  CSRF. The API stays stateless.
- **Rejected:**
  - localStorage, which any injected script can read.
  - Refresh tokens: out of scope (section 2). The user signs in again after 15
    minutes.

### 8. AI without a key: the mock mode

- **Chosen:** `AI_MODE=mock` is the default. Its vectors are a hashed bag of
  words:
  - stop words are dropped and words get a crude stem;
  - each word goes to 4 signed positions, so a collision between two different
    words adds little noise;
  - the vector is normalized.

  Recommendations and answers are put together from the courses found, with
  no model call. Both modes go through one `Client` with `embed` and
  `complete`.
- **Why:** `docker compose up`, CI and `check_all.py` must work on a clean
  machine with no key and no network. Identical words give close vectors, so
  ordering, the threshold and the "updated after an edit" check can all be
  tested.
- **Live mode:**
  - Any OpenAI-compatible provider through the official SDK: OpenAI, or Google
    Gemini (free tier) with `OPENAI_BASE_URL`. The calls use Chat Completions,
    the format both share.
  - Timeout 20 seconds, one retry, `max_tokens=2000` (thinking models spend part
    of it on reasoning).
  - Structured output into a Pydantic schema, which the server checks again
    (the courses exist, no repeats, reasons of at most 300 characters).
  - An invalid answer is retried once, then gives 502.
  - A provider error (429, 5xx, timeout, wrong key) gives 503 `ai-unavailable`,
    and the rest of the site keeps working.
  - The model sees only the public fields of courses.
  - The system prompts are files in `api/prompts/`. The student's text goes as
    a separate message.
  - The log records the model, the duration and the token counts, never the
    text.
- **Rejected:**
  - Skipping the AI tests when there's no key: the routes would go untested in
    CI.
  - A recorded set of responses: it breaks as soon as the catalog changes.

## Known limitations

These are deliberately out of scope (section 2 of the specification), plus a few
that come from the choices above.

- There's no e-mail confirmation, password recovery or two-factor sign-in.
- There are no refresh tokens and no token revocation. A token lives 15
  minutes, and signing out deletes the cookie, but a copied token keeps
  working until it expires.
- Likes aren't limited to one per user. A like increases the counter, as in
  lab 5.
- Everything assumes one API instance: the WebSocket hub, the tickets and the
  video volume. Decisions 3, 4 and 6 describe what changes for two.
- Videos aren't transcoded and there's no HLS or CDN. A clip is served in the
  format it was uploaded in (MP4 or WebM). The lesson duration is entered by
  the administrator, not read from the file.
- Mock search matches words, not meaning (decision 5).
- Two sign-in attempts racing at the limit can both pass (decision 2).
- The sign-in limit is per e-mail only: an address can be locked out on purpose,
  and password spraying across many addresses isn't slowed (decision 2).
- Payments, e-mail, translations and a mobile app aren't built. The only file
  uploads are lesson videos.
