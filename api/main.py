"""The application: middleware, error handlers and the route modules."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import counter
import logs  # noqa: F401  (configures logging before anything logs)
import problem
from config import settings
from graphql_api import graphql_app
from routes import auth, courses, health, people

# SEC-11: no documentation and no schema in production
docs = {"docs_url": None, "redoc_url": None, "openapi_url": None} if settings.is_production else {}

app = FastAPI(
    title="Course Catalog API",
    description="REST and GraphQL API of the course catalog.",
    version="1.0.0",
    **docs,
)
problem.install(app)
counter.install(app)

app.add_middleware(
    CORSMiddleware,
    # SEC-08: one exact origin from FRONTEND_ORIGIN, never "*"
    allow_origins=[settings.frontend_origin],
    # the API does not use cookies; tokens go in the Authorization header,
    # and only the Next.js server sends them
    allow_credentials=False,
    # the browser calls the API directly only for public reads
    allow_methods=["GET"],
    allow_headers=[],
    expose_headers=["X-Total-Count"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(courses.router)
app.include_router(people.router)
app.include_router(graphql_app, prefix="/graphql")
