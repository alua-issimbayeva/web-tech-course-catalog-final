"""Development checks for the catalog and authentication.
Run python check_all.py against the local stack. Requires httpx.
Each run registers unique test users and leaves the demo courses unchanged.
"""

import base64
import json
import os
import re
import secrets
import statistics
import sys
import time
import traceback
from collections.abc import Callable

import httpx


def setting(name: str, default: str) -> str:
    # An empty value counts as unset: .env.example leaves ADMIN_EMAIL= empty
    return os.environ.get(name) or default


API_URL = setting("API_URL", "http://127.0.0.1:8000").rstrip("/")
WEB_URL = setting("WEB_URL", "http://127.0.0.1:3000").rstrip("/")
FRONTEND_ORIGIN = setting("FRONTEND_ORIGIN", "http://localhost:3000")
ADMIN_EMAIL = setting("ADMIN_EMAIL", "admin@example.com")
ADMIN_PASSWORD = setting("ADMIN_PASSWORD", "admin-demo-password")

PROBLEM = "https://example.com/problems/"
EVIL = "https://evil.example"
MISSING = 999_999_999  # an id no row has

# Routes open to a guest: the "all" rows of table 5.1. Every other route in
# /openapi.json must answer 401 without a token, so a new route that forgets its
# protection fails the run. /graphql is one URL for many operations: its fields are
# protected one by one and are checked in the GraphQL section.
PUBLIC = {
    ("GET", "/health"),
    ("POST", "/auth/register"),
    ("POST", "/auth/login"),
    ("GET", "/courses"),
    ("GET", "/courses/{course_id}"),
    ("GET", "/courses/{course_id}/lessons"),
    ("GET", "/stats/courses"),
    ("GET", "/graphql"),
    ("POST", "/graphql"),
}

api = httpx.Client(base_url=API_URL, timeout=60)
web = httpx.Client(base_url=WEB_URL, timeout=60, follow_redirects=False)
results: list[bool] = []


# ---------------------------------------------------------------- helpers


def check(description: str, passed: object, fact: object = "") -> bool:
    passed = bool(passed)
    results.append(passed)
    print(f"{'ok  ' if passed else 'FAIL'}  {description} - {fact}")
    return passed


def body(response: httpx.Response) -> dict:
    try:
        data = response.json()
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {"items": data}


def expect(description: str, response: httpx.Response, status: int, code: str = "") -> bool:
    """The status, and for an error also Problem Details with the right type (API-01)."""
    passed = response.status_code == status
    fact = str(response.status_code)
    if status >= 400:
        kind = response.headers.get("content-type", "")
        problem_type = str(body(response).get("type", ""))
        passed = (
            passed
            and kind.startswith("application/problem+json")
            and problem_type.startswith(PROBLEM)
            and (not code or problem_type == PROBLEM + code)
        )
        fact += " " + (problem_type.removeprefix(PROBLEM) or kind or "no content type")
    return check(description, passed, fact)


def bearer(token: str | None) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"} if token else {}


def unique(label: str) -> str:
    return f"check-{label}-{secrets.token_hex(4)}"


def login(email: str, password: str) -> httpx.Response:
    return api.post("/auth/login", data={"username": email, "password": password})


class User:
    """A student made by this run through public registration."""

    def __init__(self, label: str, password_length: int = 20):
        self.email = unique(label) + "@example.test"
        self.password = secrets.token_hex(password_length)[:password_length]
        self.response = api.post(
            "/auth/register",
            json={"email": self.email, "name": f"Check {label}", "password": self.password},
        )
        self.token = body(self.response).get("access_token")
        self.id = body(api.get("/me", headers=self.auth)).get("studentId")

    @property
    def auth(self) -> dict[str, str]:
        return bearer(self.token)


def gql(query: str, token: str | None = None, **variables) -> tuple[httpx.Response, dict]:
    response = api.post(
        "/graphql", json={"query": query, "variables": variables}, headers=bearer(token)
    )
    return response, body(response)


def gql_error(answer: dict) -> str:
    errors = answer.get("errors") or []
    return errors[0].get("message", "") if errors else ""


def aliases(count: int) -> str:
    """One query that asks for the catalog `count` times under different names."""
    return "{ " + " ".join(f"a{n}: courses(limit: 1) {{ id }}" for n in range(count)) + " }"


def unsigned_token(subject: str) -> str:
    """A JWT with alg=none: a server that trusts the header would accept it."""

    def encode(part: dict) -> str:
        raw = json.dumps(part, separators=(",", ":")).encode()
        return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

    header = encode({"alg": "none", "typ": "JWT"})
    payload = encode({"sub": subject, "exp": int(time.time()) + 3600})
    return f"{header}.{payload}."


# Everything the sections share: users and tokens.
ctx: dict = {}
SECTIONS: list[Callable[[], None]] = []


def section(fn: Callable[[], None]) -> Callable[[], None]:
    SECTIONS.append(fn)
    return fn


# ---------------------------------------------------------------- sections


@section
def basics() -> None:
    print("\n== service")
    expect("GET /health answers", api.get("/health"), 200)
    response = login(ADMIN_EMAIL, ADMIN_PASSWORD)
    expect("the administrator signs in", response, 200)
    ctx["admin"] = bearer(body(response).get("access_token"))


@section
def access_matrix() -> None:
    print("\n== access matrix from /openapi.json (QA-03, SEC-01)")
    paths = api.get("/openapi.json").json()["paths"]
    routes = [(method.upper(), path) for path, item in paths.items() for method in item]
    check("the description lists the routes", len(routes) >= 15, f"{len(routes)} routes")
    missing = PUBLIC - set(routes)
    check("every PUBLIC route exists", not missing, sorted(missing) or "all present")

    leaks = []
    for method, path in routes:
        if (method, path) in PUBLIC:
            continue
        # A missing id and an empty body: protection must fire before the handler
        url = re.sub(r"\{[^}]+\}", str(MISSING), path)
        response = api.request(method, url, json={} if method in ("POST", "PUT") else None)
        is_problem = response.headers.get("content-type", "").startswith("application/problem")
        if response.status_code != 401 or not is_problem:
            leaks.append(f"{method} {path} -> {response.status_code}")
    closed = len(routes) - len(PUBLIC)
    check(f"all {closed} non-public routes give 401 to a guest", not leaks, leaks or "none open")


@section
def registration() -> None:
    print("\n== registration (FR-03, SEC-02)")
    alice = User("alice", password_length=15)
    expect("registration with a 15-character password", alice.response, 201)
    check("registration signs the user in", alice.token, "token issued")
    check("the password is not in the response", alice.password not in alice.response.text)
    me = body(api.get("/me", headers=alice.auth))
    check("a registered user is a student", me.get("role") == "student", me.get("role"))
    ctx["alice"] = alice

    form = {"email": alice.email, "name": "Again", "password": "x" * 20}
    expect("the same e-mail again", api.post("/auth/register", json=form), 409, "email-taken")
    form["email"] = alice.email.upper()
    expect(
        "the same e-mail in another case",
        api.post("/auth/register", json=form),
        409,
        "email-taken",
    )

    fresh = unique("weak") + "@example.test"
    short = api.post("/auth/register", json={"email": fresh, "name": "Weak", "password": "p" * 14})
    expect("a 14-character password", short, 422)
    fields = [error.get("field") for error in body(short).get("errors", [])]
    check("422 names the field in errors", "password" in fields, fields)
    long = api.post("/auth/register", json={"email": fresh, "name": "Long", "password": "p" * 129})
    expect("a 129-character password", long, 422)
    expect(
        "a one-letter name",
        api.post("/auth/register", json={"email": fresh, "name": "A", "password": "p" * 20}),
        422,
    )
    expect(
        "registration that asks for the admin role",
        api.post(
            "/auth/register",
            json={"email": fresh, "name": "Mallory", "password": "p" * 20, "role": "admin"},
        ),
        422,
    )
    upper = User("Upper")
    upper_me = body(api.get("/me", headers=upper.auth))
    check(
        "the e-mail is stored in lower case",
        upper_me.get("email") == upper.email.lower(),
        upper_me.get("email"),
    )
    ctx["bob"] = User("bob")


@section
def sign_in() -> None:
    print("\n== sign-in and tokens (SEC-03)")
    alice = ctx["alice"]
    response = login(alice.email, alice.password)
    expect("sign-in with the right password", response, 200)
    check("the token type is bearer", body(response).get("token_type") == "bearer")
    expect("sign-in with the e-mail in upper case", login(alice.email.upper(), alice.password), 200)

    victim = User("lockout")  # a separate user: its lockout disturbs nothing else
    nobody = unique("nobody") + "@example.test"
    wrong, unknown = [], []
    timing = {"known": [], "unknown": []}
    for _ in range(4):  # alternate, so noise falls on both cases equally
        start = time.perf_counter()
        wrong.append(login(victim.email, "wrong-password-123"))
        timing["known"].append(time.perf_counter() - start)
        start = time.perf_counter()
        unknown.append(login(nobody, "wrong-password-123"))
        timing["unknown"].append(time.perf_counter() - start)
    expect("a wrong password", wrong[0], 401)
    expect("an unknown e-mail", unknown[0], 401)
    same = body(wrong[0]) == body(unknown[0])
    check("wrong password and unknown e-mail give the same answer", same, body(wrong[0]))
    known_ms = statistics.median(timing["known"]) * 1000
    unknown_ms = statistics.median(timing["unknown"]) * 1000
    check(
        "and take about the same time",
        0.5 <= known_ms / unknown_ms <= 2,
        f"median {known_ms:.0f} ms vs {unknown_ms:.0f} ms",
    )
    fifth = login(victim.email, "wrong-password-123")
    expect("the fifth wrong attempt is still 401", fifth, 401)
    sixth = login(victim.email, "wrong-password-123")
    expect("the sixth wrong attempt", sixth, 429, "rate-limited")
    retry = sixth.headers.get("retry-after", "")
    check("429 carries Retry-After", retry.isdigit() and int(retry) > 0, retry or "missing")
    expect("while locked even the right password", login(victim.email, victim.password), 429)
    check(
        "the locked user's other sessions still work",
        api.get("/me", headers=victim.auth).is_success,
    )

    expect("GET /me without a token", api.get("/me"), 401)
    expect("GET /me with a forged token", api.get("/me", headers=bearer("a.b.c")), 401)
    expect(
        "GET /me with an unsigned (alg=none) token",
        api.get("/me", headers=bearer(unsigned_token(str(alice.id)))),
        401,
    )
    expect(
        "SQL in the sign-in e-mail is just a wrong e-mail",
        login("' OR '1'='1", "anything-anything"),
        401,
    )


@section
def catalog() -> None:
    print("\n== catalog (FR-01, FR-08, API-02, API-05, SEC-04)")
    response = api.get("/courses", params={"page_size": 100})
    expect("GET /courses", response, 200)
    total = response.headers.get("x-total-count", "")
    check("X-Total-Count is present", total.isdigit(), total or "missing")
    courses = response.json()
    check("demo data has at least 12 courses", len(courses) >= 12, f"{len(courses)} courses")
    queries = response.headers.get("x-sql-queries", "?")
    check(
        "the course list takes at most 3 SQL queries",
        queries.isdigit() and int(queries) <= 3,
        queries,
    )

    for name, value in [("level", "x"), ("sort", "x"), ("page_size", 101), ("page", 0)]:
        expect(f"/courses?{name}={value}", api.get("/courses", params={name: value}), 422)
    beginners = api.get("/courses", params={"level": "beginner", "page_size": 100}).json()
    check(
        "level=beginner returns only beginner courses",
        beginners and all(course["level"] == "beginner" for course in beginners),
        f"{len(beginners)} courses",
    )
    electives = api.get("/courses", params={"is_elective": "true", "page_size": 100}).json()
    check(
        "is_elective=true returns only electives",
        electives and all(course["isElective"] for course in electives),
        f"{len(electives)} courses",
    )

    injection = "' OR '1'='1"
    for name in ("level", "sort"):
        expect(f"SQL in {name} is rejected", api.get("/courses", params={name: injection}), 422)
    found = api.get("/courses", params={"q": injection})
    check(
        "SQL in q is plain text: no error, no extra rows",
        found.status_code == 200 and int(found.headers.get("x-total-count", 1)) == 0,
        f"{found.status_code}, {found.headers.get('x-total-count')} found",
    )
    expect("a missing course", api.get("/courses/no-such-course"), 404, "course-not-found")
    expect("course statistics are public", api.get("/stats/courses"), 200)


@section
def cors() -> None:
    print("\n== CORS (SEC-08)")
    preflight = {"Access-Control-Request-Method": "GET"}
    evil = api.options("/courses", headers={"Origin": EVIL, **preflight})
    check(
        "a preflight from a foreign origin gets no Allow-Origin",
        "access-control-allow-origin" not in evil.headers,
        evil.headers.get("access-control-allow-origin", "absent"),
    )
    evil_get = api.get("/courses", headers={"Origin": EVIL})
    check(
        "a foreign origin's GET gets no Allow-Origin",
        "access-control-allow-origin" not in evil_get.headers,
        evil_get.headers.get("access-control-allow-origin", "absent"),
    )
    own = api.options("/courses", headers={"Origin": FRONTEND_ORIGIN, **preflight})
    allowed = own.headers.get("access-control-allow-origin")
    check("the frontend's origin is allowed", allowed == FRONTEND_ORIGIN, allowed)
    check(
        "credentials are not allowed",
        own.headers.get("access-control-allow-credentials") != "true",
        own.headers.get("access-control-allow-credentials", "absent"),
    )
    exposed = api.get("/courses", headers={"Origin": FRONTEND_ORIGIN})
    check(
        "X-Total-Count is exposed to the browser",
        "x-total-count" in exposed.headers.get("access-control-expose-headers", "").lower(),
        exposed.headers.get("access-control-expose-headers", "absent"),
    )


@section
def permissions() -> None:
    print("\n== Student and administrator permissions")
    alice, bob = ctx["alice"], ctx["bob"]
    admin = ctx["admin"]
    for suffix in ("", "/enrollments"):
        url = f"/students/{alice.id}{suffix}"
        expect("owner can read " + url, api.get(url, headers=alice.auth), 200)
        expect("other student denied " + url, api.get(url, headers=bob.auth), 403)
        expect("admin can read " + url, api.get(url, headers=admin), 200)
    expect("student cannot list all enrollments", api.get("/enrollments", headers=alice.auth), 403)
    expect("admin can list all enrollments", api.get("/enrollments", headers=admin), 200)
    expect("student cannot create profiles", api.post(
        "/students", json={"email": bob.email, "name": "Demo"}, headers=alice.auth
    ), 403)
    expect("missing course", api.post(
        "/enrollments", json={"courseId": unique("missing")}, headers=alice.auth
    ), 404, "course-not-found")
    expect("cannot enroll another student", api.post(
        "/enrollments", json={"courseId": "modern-frontend", "studentId": bob.id}, headers=alice.auth
    ), 403)


@section
def graphql() -> None:
    print("\n== GraphQL (SEC-01, SEC-09)")
    admin, alice, bob = ctx["admin"], ctx["alice"], ctx["bob"]
    admin_token = admin["Authorization"].removeprefix("Bearer ")

    _, answer = gql("{ courses(limit: 2) { id enrolledCount } }")
    check(
        "a guest reads the catalog",
        len(answer.get("data", {}).get("courses", [])) == 2,
        gql_error(answer) or "2 courses",
    )
    _, answer = gql("{ me { id } }")
    check("a guest asks for me", gql_error(answer), gql_error(answer) or "answered")
    _, answer = gql("{ students(limit: 1) { id } }", alice.token)
    check("a student lists students", gql_error(answer), gql_error(answer) or "answered")
    _, answer = gql("{ students(limit: 1) { id } }", admin_token)
    check(
        "the administrator lists students", not gql_error(answer), gql_error(answer) or "answered"
    )
    _, answer = gql("{ courses(limit: 1) { enrollments { id } } }", alice.token)
    check("a student lists who is enrolled", gql_error(answer), gql_error(answer) or "answered")
    query = "query($id: ID!) { student(id: $id) { id email } }"
    _, answer = gql(query, bob.token, id=str(alice.id))
    check("a student reads another student", gql_error(answer), gql_error(answer) or "answered")
    _, answer = gql(query, alice.token, id=str(alice.id))
    email = (answer.get("data") or {}).get("student", {}).get("email")
    check("a student reads themselves", email == alice.email, email or gql_error(answer))
    _, answer = gql("{ courses(limit: 101) { id } }")
    check("limit 101", gql_error(answer), gql_error(answer) or "answered")

    depth5 = "{ courses(limit: 1) { enrollments { student { enrollments { course { id } } } } } }"
    depth6 = (
        "{ courses(limit: 1) { enrollments { student { enrollments "
        "{ course { enrollments { id } } } } } } }"
    )
    _, answer = gql(depth5, admin_token)
    check("depth 5 is allowed", not gql_error(answer), gql_error(answer) or "answered")
    _, answer = gql(depth6, admin_token)
    check("depth 6 is rejected", "depth" in gql_error(answer), gql_error(answer) or "answered")
    _, answer = gql(aliases(10))
    check("10 aliases are allowed", not gql_error(answer), gql_error(answer) or "answered")
    _, answer = gql(aliases(11))
    check("11 aliases are rejected", "alias" in gql_error(answer), gql_error(answer) or "answered")

    _, answer = gql("{ me { student { name enrollments { id } } } }", alice.token)
    student = ((answer.get("data") or {}).get("me") or {}).get("student") or {}
    check("a new student has no enrollments", student.get("enrollments") == [], gql_error(answer))


@section
def frontend() -> None:
    print("\n== frontend (SEC-06, FR-03, FR-04)")
    nonces = []
    for page in ("/", "/login"):
        response = web.get(page)
        policy = response.headers.get("content-security-policy", "")
        directives = {
            part.split()[0]: part.split()[1:] for part in policy.split(";") if part.strip()
        }
        script = directives.get("script-src", [])
        nonce = next((value for value in script if value.startswith("'nonce-")), "")
        nonces.append(nonce)
        check(
            f"CSP on {page}: nonce, no unsafe-inline, object/media/base/frame rules",
            response.status_code == 200
            and nonce
            and "'unsafe-inline'" not in script
            and directives.get("object-src") == ["'none'"]
            and directives.get("media-src") == ["'self'"]
            and directives.get("base-uri") == ["'self'"]
            and directives.get("frame-ancestors") == ["'none'"],
            policy[:90] or f"{response.status_code}, no CSP",
        )
        check(
            f"{page}: nosniff and strict-origin-when-cross-origin",
            response.headers.get("x-content-type-options") == "nosniff"
            and response.headers.get("referrer-policy") == "strict-origin-when-cross-origin",
            {
                key: response.headers.get(key)
                for key in ("x-content-type-options", "referrer-policy")
            },
        )
    check(
        "every response gets a fresh nonce",
        nonces[0] and nonces[0] != nonces[1],
        "differ" if nonces[0] != nonces[1] else "same",
    )

    for page in ("/my-courses", "/account"):
        response = web.get(page)
        location = response.headers.get("location", "")
        check(
            f"{page} without a session redirects to sign-in with next",
            response.status_code in (302, 303, 307) and f"/login?next=%2F{page[1:]}" in location,
            f"{response.status_code} {location}",
        )
    register = web.get("/register")
    check("registration form is available", register.status_code == 200 and
          'name="password"' in register.text, register.status_code)
    courses = web.get("/courses")
    check("catalog renders data from the API", courses.status_code == 200 and
          "Modern Frontend" in courses.text, courses.status_code)


def main() -> int:
    print(f"API {API_URL}, frontend {WEB_URL}")
    with api, web:
        for run in SECTIONS:
            try:
                run()
            except Exception as error:
                check(f"section {run.__name__} completed", False, type(error).__name__)
                traceback.print_exc(limit=2)
    passed = sum(results)
    print(f"\n{passed} of {len(results)} as expected")
    return 0 if results and passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
