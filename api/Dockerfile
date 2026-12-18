# DEP-03: a multi-stage build, explicit base versions, a non-root user.

FROM python:3.13.12-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /venv
COPY requirements.txt /tmp/requirements.txt
RUN /venv/bin/pip install -r /tmp/requirements.txt

FROM python:3.13.12-slim
ENV PATH="/venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 VIDEO_DIR=/data/videos
# the video directory exists in the image and belongs to the process user, so a
# new named volume mounted there is owned by that user too, not by root
RUN useradd --uid 10001 --create-home --shell /usr/sbin/nologin app \
    && mkdir -p /data/videos \
    && chown app:app /data/videos
COPY --from=build /venv /venv
WORKDIR /app
COPY --chown=app:app . .
USER app
EXPOSE 8000
CMD ["sh", "entrypoint.sh"]
