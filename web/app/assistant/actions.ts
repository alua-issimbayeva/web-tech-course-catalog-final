"use server";

import { redirect } from "next/navigation";
import { apiFetch, fieldErrors, problemCode, type Problem } from "@/lib/api";
import { sessionToken } from "@/lib/dal";
import { loginUrl } from "@/lib/next-path";

// The browser never holds the API token: these actions call the API with the
// session's token from the httpOnly cookie, and the API counts the requests
// per user (AI-04).

export type Source = { courseId: string; title: string; score: number };
export type Recommendation = { courseId: string; title: string; reason: string };

type Failure = { status: "error"; error: string; fieldError?: string; value: string };
type Idle = { status: "idle"; value: string };

export type RecommendState =
  | Idle
  | Failure
  | { status: "done"; value: string; items: Recommendation[]; mode: string; model: string };
export type AskState =
  | Idle
  | Failure
  | { status: "done"; value: string; answer: string; sources: Source[]; mode: string };
export type SearchState = Idle | Failure | { status: "done"; value: string; results: Source[] };

const PATH = "/assistant";

async function token(): Promise<string> {
  const session = await sessionToken();
  if (!session) redirect(loginUrl(PATH));
  return session.token;
}

/** A clear sentence for every refusal, so the page never shows a bare status. */
async function failure(res: Response, value: string, field: string): Promise<Failure> {
  if (res.status === 401) redirect(loginUrl(PATH, "expired"));
  const problem = (await res.json().catch(() => null)) as Problem | null;
  const code = problem ? problemCode(problem) : "";
  if (res.status === 422) {
    const message = fieldErrors(problem)[field] ?? "Check the text and try again.";
    return { status: "error", error: message, fieldError: message, value };
  }
  if (code === "rate-limited") {
    const seconds = res.headers.get("retry-after");
    const wait = seconds ? `in ${seconds} s` : "in a minute";
    return {
      status: "error",
      error: `Too many requests to the assistant: try again ${wait}.`,
      value,
    };
  }
  if (code === "ai-unavailable") {
    return {
      status: "error",
      error: "The AI assistant is unavailable right now. The rest of the site still works.",
      value,
    };
  }
  if (code === "ai-bad-response") {
    return { status: "error", error: "The AI gave an invalid answer. Try again.", value };
  }
  if (code === "course-not-found") {
    return { status: "error", error: "There are no courses left to recommend.", value };
  }
  return { status: "error", error: "Something went wrong. Try again.", value };
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function recommend(_: RecommendState, form: FormData): Promise<RecommendState> {
  const interests = text(form, "interests");
  const auth = await token();
  const res = await apiFetch("/ai/recommend", { method: "POST", token: auth, json: { interests } });
  if (!res.ok) return failure(res, interests, "interests");
  const data = (await res.json()) as {
    recommendations: { courseId: string; reason: string }[];
    mode: string;
    model: string;
  };
  // the API returns ids; titles come from the catalog itself, not from the model
  const items = await Promise.all(
    data.recommendations.map(async ({ courseId, reason }) => {
      const course = await apiFetch(`/courses/${encodeURIComponent(courseId)}`);
      const title = course.ok ? ((await course.json()) as { title: string }).title : courseId;
      return { courseId, title, reason };
    }),
  );
  return { status: "done", value: interests, items, mode: data.mode, model: data.model };
}

export async function ask(_: AskState, form: FormData): Promise<AskState> {
  const question = text(form, "question");
  const auth = await token();
  const res = await apiFetch("/ai/ask", { method: "POST", token: auth, json: { question } });
  if (!res.ok) return failure(res, question, "question");
  const data = (await res.json()) as { answer: string; sources: Source[]; mode: string };
  return { status: "done", value: question, ...data };
}

export async function search(_: SearchState, form: FormData): Promise<SearchState> {
  const q = text(form, "q");
  const auth = await token();
  const params = new URLSearchParams({ q, limit: "5" });
  const res = await apiFetch(`/search?${params}`, { token: auth });
  if (!res.ok) return failure(res, q, "q");
  return { status: "done", value: q, results: (await res.json()) as Source[] };
}
