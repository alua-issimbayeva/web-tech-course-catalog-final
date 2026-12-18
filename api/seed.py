"""Seed the catalog and initial users without resetting existing data."""

import sys

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from config import settings
from db import SessionLocal
from models import Course, Enrollment, Student, User
from security import password_hash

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


def seed_courses(db: Session) -> None:
    existing = set(db.scalars(select(Course.id)))
    for cid, title, description, credits, elective, likes, level in COURSES:
        if cid not in existing:
            db.add(Course(id=cid, title=title, description=description, credits=credits,
                          is_elective=elective, likes=likes, level=level))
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
    db.commit()


def seed_production_admin(db: Session) -> None:
    ensure_user(db, settings.admin_email.strip().lower(),
                settings.admin_password.get_secret_value(), "admin")
    db.commit()


def main() -> None:
    with SessionLocal() as db:
        seed_courses(db)
        if settings.is_production:
            seed_production_admin(db)
        else:
            seed_people(db)
    print(f"seed: done ({settings.env})")


if __name__ == "__main__":
    sys.exit(main())
