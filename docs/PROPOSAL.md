# Proposal: extra features

## Chosen features (FX-01)

Both features are implemented. Migration 0008 adds the per-student playback position. The integration checks cover both features.

| Feature | Points | Why |
|---------|--------|-----|
| Similar courses | 1 | It uses the course embeddings that AI-05 already stores. A student sees related courses on every course page, with no model call and no cost, in mock and live alike. |
| Resume where you left off | 1 | Video lessons are long, and students come back to them later. The lesson opens at the second where the student stopped, and "Continue" in My courses leads straight there. It builds on the lesson and progress code of VID-05. |

Both features stay close to what the core already does: vectors for one, and
lessons, enrollments and the player for the other. That leaves time to finish
them properly, with permissions, errors, migrations, interface states and
checks, rather than adding a larger feature at the end.

## Data

`lesson_positions` is the new table. `course_embeddings` already exists (AI-05)
and Similar courses only reads it.

```mermaid
erDiagram
    courses ||--o{ lessons : "CASCADE"
    courses ||--o| course_embeddings : "CASCADE"
    students ||--o{ lesson_progress : "CASCADE"
    lessons ||--o{ lesson_progress : "CASCADE"
    students ||--o{ lesson_positions : "CASCADE"
    lessons ||--o{ lesson_positions : "CASCADE"

    lesson_positions {
        bigint student_id PK "FK students"
        bigint lesson_id PK "FK lessons, indexed"
        int position_seconds "CHECK 0..21600"
        timestamptz updated_at
    }
    course_embeddings {
        text course_id PK "FK courses"
        text model
        text content_hash
        vector embedding
    }
```

- The primary key `(student_id, lesson_id)` keeps one place per student and
  lesson. A new report overwrites the old one (`INSERT … ON CONFLICT DO
  UPDATE`).
- The place is kept apart from `lesson_progress`, where a row means
  "completed". A place in the middle of a lesson isn't a completion.
- The server clamps the second to the lesson's duration, because the database
  can't compare it with another table's column.
- Migration: `api/alembic/versions/0008_lesson_positions.py`.

## Architecture

```mermaid
flowchart LR
    player["LessonPlayer<br/>(client)"] -- "Server Action<br/>every 15 s and on pause" --> next["Next.js server"]
    next -- "PUT /lessons/{id}/position<br/>Bearer JWT" --> api["FastAPI"]
    page["Course page<br/>(Server Component)"] -- "GET /courses/{id}/similar" --> api
    api --> db[("PostgreSQL<br/>lesson_positions,<br/>course_embeddings")]
```

## Pages and routes

| Route | Access | Answer | Errors |
|-------|--------|--------|--------|
| `GET /courses/{id}/similar?limit=4` | all | 200, up to `limit` (1–10) courses: courseId, title, level, score | 404 course-not-found; 422 |
| `PUT /lessons/{id}/position` with `{"positionSeconds": 0..21600}` | an enrolled student | 204 | 401; 403 (admin, not enrolled); 404 lesson-not-found; 422 |
| `GET /lessons/{id}` (changed) | as before | adds `positionSeconds` (the caller's own place, or null) and `tracksPosition` | as before |
| `GET /courses/{id}/progress` and GraphQL `Enrollment.progress` (changed) | as before | add `resumeLessonId` and `resumeSeconds`. The second is shown only to the owner (the administrator gets 0) | as before |

| Page | What changes |
|------|--------------|
| `/courses/[id]` | A "Similar courses" block for everyone, with an empty state and an error text. "Continue from m:ss" for an enrolled student. |
| `/courses/[id]/lessons/[lessonId]` | The player opens at `?t=` or at the saved second, and reports its place every 15 s and on pause. |
| `/my-courses` | "Continue from m:ss" leads to the lesson and the second. |

**Where to resume:** the lesson with the most recently saved place that isn't
completed. If there's none, it's the first uncompleted lesson, at 0.

## Risks

| Risk | What we do |
|------|------------|
| The duration the administrator entered is shorter than the real clip, so the player reports a second past it. | The server clamps to the duration instead of answering 422 in the background. |
| Reports every 15 s from many students load the API. | One small upsert per report, and nothing is sent if the second hasn't changed. |
| In mock mode, "similar" means shared words, so the demo descriptions give weak matches. | A minimum score of 0.1 hides pure noise. Live embeddings match by meaning (shown at the defense). |
| The place of one student leaks to another. | Each read takes the student from the token. The GraphQL resolver returns the second only to the owner. `check_all.py` checks both. |
| My courses gets an N+1 query for the places. | Completion marks and places come in one `UNION ALL` query, so My courses stays at 6 SQL queries. |

## Proposed responsibilities by week

| Week | Inzhu · API | Anelya · web | Alua · DevOps and AI |
|------|-------------|--------------|----------------------|
| 11 | Review schema and permissions | Sketch course and player states | Review embedding reuse and the test plan |
| 12 | Add migration 0008 and the position endpoint | Wire up player events | Add permission checks to the test suite |
| 13 | Add the similar courses endpoint | Restore the saved time | Check similarity scores in mock and live modes |
| 14 | Check query counts and ownership | Add Continue and related course cards | Exercise both features in CI |
| 15 | Verify persistence | Check the demo in two browsers | Verify deployment and prepare the walkthrough |
