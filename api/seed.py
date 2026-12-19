"""Demo data, loaded at every start of the API container (FR-08, SEC-11).

Idempotent: every row is looked up by its natural key (course id, e-mail,
course + lesson title, the enrollment pair) and inserted only if missing, so a
second start duplicates nothing. A demo lesson gets a video (a copy of
seed/sample.mp4 under a new random name) only if it has none or its file is
gone, so the files are not duplicated either.

development: the catalog, the lessons, an administrator and demo students.
production:  the catalog and lessons, and only the administrator from
             ADMIN_EMAIL / ADMIN_PASSWORD: the demo passwords do not exist there.
"""

import shutil
import sys
import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

import videos
from config import settings
from db import SessionLocal
from models import Course, Enrollment, Lesson, LessonProgress, Student, User
from security import password_hash

SAMPLE = Path(__file__).parent / "seed" / "sample.mp4"

# (id, title, description, credits, is_elective, likes, level)
COURSES = [
    ("modern-frontend", "Modern Frontend: React & Next.js",
     "React 19, Server Components, and the App Router.", 5, False, 24, "intermediate"),
    ("backend-fastapi", "Backend Foundations: FastAPI",
     "Async REST APIs in Python with FastAPI and Pydantic.", 5, False, 19, "intermediate"),
    ("databases-postgresql", "Relational Databases: PostgreSQL",
     "Schemas, SQLAlchemy, and migrations with Alembic.", 5, False, 15, "intermediate"),
    ("api-design", "API Design: REST vs GraphQL",
     "Comparing REST and GraphQL in one hands-on project.", 4, True, 11, "beginner"),
    ("web-security", "Web Security Essentials",
     "JWT/OAuth2, XSS, CSRF, and SQL injection defense.", 4, False, 21, "intermediate"),
    ("ai-integration", "AI/LLM Integration",
     "LLM features in an app via the OpenAI API.", 5, True, 32, "beginner"),
    ("html-css-basics", "HTML and CSS Basics",
     "Semantic markup, the box model, flexbox and grid for your first web pages.",
     3, False, 9, "beginner"),
    ("javascript-fundamentals", "JavaScript Fundamentals",
     "Values, functions, objects, promises and the event loop, step by step.",
     4, False, 17, "beginner"),
    ("devops-docker", "DevOps with Docker and CI",
     "Images, Compose, healthchecks and a GitHub Actions pipeline for every change.",
     4, True, 8, "intermediate"),
    ("distributed-systems", "Distributed Systems",
     "Replication, consensus, queues and what breaks when a service runs twice.",
     6, True, 6, "advanced"),
    ("ml-foundations", "Machine Learning Foundations",
     "Regression, classification, evaluation and the maths behind them.",
     6, True, 13, "advanced"),
    ("ux-accessibility", "UX and Accessibility",
     "Designing interfaces that work with a keyboard, a screen reader and a phone.",
     3, True, 7, "beginner"),
]

# course id -> [(title, description, duration in seconds, is_preview)]
LESSONS = {
    "modern-frontend": [
        ("Welcome and course map", "What we build and how the course is organised.", 240, True),
        ("Server and Client Components", "Where code runs and how to choose.", 720, False),
        ("Routing with the App Router", "Layouts, pages, loading and error files.", 660, False),
        ("Forms and Server Actions", "Mutations without an API layer of your own.", 840, False),
    ],
    "backend-fastapi": [
        ("Your first FastAPI app", "Routes, path and query parameters.", 300, True),
        ("Validation with Pydantic", "Models, errors and the 422 response.", 600, False),
        ("Dependencies and the database", "Sessions per request with SQLAlchemy.", 780, False),
    ],
    "web-security": [
        ("The threat landscape", "What attackers want and the OWASP Top 10.", 420, True),
        ("Passwords and sessions", "Argon2id, cookies and tokens.", 660, False),
        ("XSS and CSP", "Escaping output and a nonce-based policy.", 720, False),
        ("CSRF and CORS", "SameSite cookies, Origin checks and preflights.", 600, False),
        ("SQL injection", "Parameters, allowlists and the ORM.", 540, False),
    ],
}

# demo accounts (development only): e-mail, name, password, role
ADMIN = ("admin@example.com", "admin-demo-password")
STUDENT_ACCOUNTS = [
    ("aigerim@example.com", "Aigerim Sadykova", "aigerim-demo-pass"),
    ("daniyar@example.com", "Daniyar Bekov", "daniyar-demo-pass"),
    ("asel@example.com", "Asel Omarova", "asel-demo-password"),
]
# students without an account (enrolled by the administrator)
STUDENT_PROFILES = [
    ("Timur Akhmetov", "timur@example.com"),
    ("Dana Nurlanovna", "dana@example.com"),
    ("Erlan Serikov", "erlan@example.com"),
    ("Madina Kassymova", "madina@example.com"),
    ("Nursultan Abenov", "nursultan@example.com"),
]
ENROLLMENTS = [
    ("aigerim@example.com", "modern-frontend"),
    ("aigerim@example.com", "backend-fastapi"),
    ("aigerim@example.com", "ai-integration"),
    ("daniyar@example.com", "modern-frontend"),
    ("daniyar@example.com", "web-security"),
    ("asel@example.com", "ai-integration"),
    ("timur@example.com", "api-design"),
    ("dana@example.com", "databases-postgresql"),
]
# partial progress: Aigerim has completed the first two lessons of one course
PROGRESS = [("aigerim@example.com", "modern-frontend", 2)]


def seed_courses(db: Session) -> None:
    existing = set(db.scalars(select(Course.id)))
    for cid, title, description, credits, elective, likes, level in COURSES:
        if cid not in existing:
            db.add(Course(id=cid, title=title, description=description, credits=credits,
                          is_elective=elective, likes=likes, level=level))
    db.commit()


def give_video(lesson: Lesson) -> None:
    """A copy of the sample clip under a new random name, if the lesson needs one."""
    if lesson.video_key and videos.path_for(lesson.video_key).is_file():
        return
    if not SAMPLE.is_file():
        print(f"seed: {SAMPLE.name} is missing, lesson {lesson.id} stays a draft")
        return
    key = f"{uuid.uuid4().hex}.mp4"
    shutil.copyfile(SAMPLE, videos.path_for(key))
    lesson.video_key, lesson.video_type, lesson.video_size = key, "mp4", SAMPLE.stat().st_size


def seed_lessons(db: Session) -> None:
    for cid, lessons in LESSONS.items():
        existing = {lesson.title: lesson for lesson in db.scalars(
            select(Lesson).where(Lesson.course_id == cid))}
        for position, (title, description, seconds, preview) in enumerate(lessons, start=1):
            lesson = existing.get(title)
            if lesson is None:
                lesson = Lesson(course_id=cid, position=position, title=title,
                                description=description, duration_seconds=seconds,
                                is_preview=preview)
                db.add(lesson)
                db.flush()
            give_video(lesson)
    db.commit()


def ensure_user(db: Session, email: str, password: str, role: str,
                student: Student | None = None) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        # an existing user keeps its password: a restart never resets it
        user = User(email=email, password_hash=password_hash.hash(password), role=role,
                    student=student)
        db.add(user)
        db.flush()
    return user


def ensure_student(db: Session, name: str, email: str) -> Student:
    student = db.scalar(select(Student).where(Student.email == email))
    if student is None:
        student = Student(name=name, email=email)
        db.add(student)
        db.flush()
    return student


def seed_people(db: Session) -> None:
    ensure_user(db, *ADMIN, role="admin")
    for email, name, password in STUDENT_ACCOUNTS:
        ensure_user(db, email, password, "student", ensure_student(db, name, email))
    for name, email in STUDENT_PROFILES:
        ensure_student(db, name, email)
    db.commit()

    by_email = {s.email: s.id for s in db.scalars(select(Student))}
    for email, cid in ENROLLMENTS:
        db.execute(pg_insert(Enrollment).values(student_id=by_email[email], course_id=cid)
                   .on_conflict_do_nothing())
    for email, cid, count in PROGRESS:
        first = db.scalars(select(Lesson.id).where(Lesson.course_id == cid)
                           .order_by(Lesson.position, Lesson.id).limit(count))
        for lesson_id in first:
            db.execute(pg_insert(LessonProgress)
                       .values(student_id=by_email[email], lesson_id=lesson_id)
                       .on_conflict_do_nothing())
    db.commit()


def seed_production_admin(db: Session) -> None:
    ensure_user(db, settings.admin_email.strip().lower(),
                settings.admin_password.get_secret_value(), "admin")
    db.commit()


def main() -> None:
    with SessionLocal() as db:
        seed_courses(db)
        seed_lessons(db)
        if settings.is_production:
            seed_production_admin(db)
        else:
            seed_people(db)
    print(f"seed: done ({settings.env})")


if __name__ == "__main__":
    sys.exit(main())
