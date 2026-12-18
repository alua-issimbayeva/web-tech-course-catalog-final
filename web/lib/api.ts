import "server-only";

// The API address for the Next.js server (in Compose: http://api:8000).
// It never reaches the browser: the browser talks to this server instead.
// Read when used, not at import: the image is built without it, and
// instrumentation.ts stops the server at startup if it is missing.
export function apiUrl(): string {
  const url = process.env.API_URL;
  if (!url) throw new Error("API_URL is not set: copy .env.example to .env");
  return url;
}

/** Problem Details (RFC 9457), the format of every API error. */
export type Problem = {
  type: string;
  title: string;
  status: number;
  detail?: string;
  errors?: { field: string; message: string }[];
};

/** The end of the problem type: "https://example.com/problems/email-taken" -> "email-taken". */
export function problemCode(problem: Problem): string {
  return problem.type.split("/").pop() ?? "";
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Problem | null,
  ) {
    super(problem?.detail ?? problem?.title ?? `API error: ${status}`);
    this.name = "ApiError";
  }

  get code(): string {
    return this.problem ? problemCode(this.problem) : "";
  }
}

type Options = {
  method?: string;
  token?: string;
  json?: unknown;
  form?: Record<string, string>;
};

/** A call to the API from the server; the token, if any, goes as Bearer. */
export async function apiFetch(path: string, options: Options = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  } else if (options.form) {
    body = new URLSearchParams(options.form);
  }
  return fetch(`${apiUrl()}${path}`, {
    method: options.method ?? "GET",
    headers,
    body,
    cache: "no-store",
  });
}

async function readProblem(res: Response): Promise<Problem | null> {
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) return null;
  try {
    return (await res.json()) as Problem;
  } catch {
    return null;
  }
}

/** Like apiFetch, but returns the JSON body or throws ApiError. */
export async function apiJson<T>(path: string, options: Options = {}): Promise<T> {
  const res = await apiFetch(path, options);
  if (!res.ok) throw new ApiError(res.status, await readProblem(res));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Field errors of a 422 as { field: message }, for messages next to the inputs. */
export function fieldErrors(problem: Problem | null): Record<string, string> {
  const result: Record<string, string> = {};
  for (const { field, message } of problem?.errors ?? []) {
    result[field] ??= message;
  }
  return result;
}
