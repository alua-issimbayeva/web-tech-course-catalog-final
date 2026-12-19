"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { ArrowUpRight, MessageCircleQuestion, Search as SearchIcon, Sparkles, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ask,
  recommend,
  search,
  type AskState,
  type RecommendState,
  type SearchState,
  type Source,
} from "./actions";

// Everything the model wrote is rendered as plain text by React: no HTML, no
// Markdown, so an answer cannot inject markup (SEC-05).

function courseHref(courseId: string): string {
  return `/courses/${encodeURIComponent(courseId)}`;
}

type PanelProps = {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  name: string;
  label: string;
  placeholder: string;
  minLength: number;
  maxLength: number;
  button: string;
  pendingLabel: string;
  action: (form: FormData) => void;
  pending: boolean;
  value: string;
  error?: string;
  fieldError?: string;
  children: ReactNode;
};

/** One tool: a form that sends on the button or Enter, then its result below. */
function Panel(props: PanelProps) {
  const field = `${props.id}-${props.name}`;
  const hint = `${field}-hint`;
  const fieldError = `${field}-error`;
  const Icon = props.icon;
  return (
    <section aria-labelledby={`${props.id}-title`} className="surface flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
          <Icon aria-hidden className="size-5" />
        </span>
        <div>
          <h2 id={`${props.id}-title`} className="section-title">
            {props.title}
          </h2>
          <p className="text-sm text-muted-foreground">{props.description}</p>
        </div>
      </div>
      <form action={props.action} className="flex flex-col gap-2">
        <label htmlFor={field} className="text-sm font-medium">
          {props.label}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={field}
            name={props.name}
            // the value survives the round trip, also without JavaScript
            defaultValue={props.value}
            key={props.value}
            required
            minLength={props.minLength}
            maxLength={props.maxLength}
            placeholder={props.placeholder}
            autoComplete="off"
            aria-invalid={props.fieldError ? true : undefined}
            aria-describedby={[hint, props.fieldError && fieldError].filter(Boolean).join(" ")}
            className="field min-w-0 flex-1"
          />
          <Button type="submit" size="lg" disabled={props.pending} className="px-4">
            {props.pending ? props.pendingLabel : props.button}
          </Button>
        </div>
        <p id={hint} className="text-xs text-muted-foreground">
          {props.minLength}–{props.maxLength} characters.
        </p>
        {props.fieldError && (
          <p id={fieldError} className="sr-only">
            {props.fieldError}
          </p>
        )}
      </form>
      <div aria-live="polite" aria-busy={props.pending}>
        {props.pending ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-primary/20 border-t-primary"
            />
            {props.pendingLabel}
          </p>
        ) : props.error ? (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {props.error}
          </p>
        ) : (
          props.children
        )}
      </div>
    </section>
  );
}

function SourceList({ sources, label }: { sources: Source[]; label: string }) {
  return (
    <div>
      <h3 className="eyebrow">{label}</h3>
      <ul className="mt-2 flex flex-col gap-2">
        {sources.map((source) => (
          <li
            key={source.courseId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background/60 px-4 py-2.5"
          >
            <Link href={courseHref(source.courseId)} className="link inline-flex items-center gap-1">
              {source.title}
              <ArrowUpRight aria-hidden className="size-3.5" />
            </Link>
            <span className="chip tabular-nums">similarity {source.score.toFixed(2)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Recommendations() {
  const [state, action, pending] = useActionState<RecommendState, FormData>(recommend, {
    status: "idle",
    value: "",
  });
  return (
    <Panel
      id="recommend"
      icon={Sparkles}
      title="Recommendations"
      description="Describe what you want to learn; courses you already take are left out."
      name="interests"
      label="Your interests"
      placeholder="e.g. building web APIs in Python"
      minLength={3}
      maxLength={500}
      button="Recommend"
      pendingLabel="Choosing courses…"
      action={action}
      pending={pending}
      value={state.value}
      error={state.status === "error" ? state.error : undefined}
      fieldError={state.status === "error" ? state.fieldError : undefined}
    >
      {state.status === "done" && (
        <div className="flex flex-col gap-3">
          <ol className="grid gap-3 md:grid-cols-2">
            {state.items.map((item, index) => (
              <li
                key={item.courseId}
                className="flex gap-3 rounded-xl border border-border bg-background/60 p-4"
              >
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-medium text-primary-foreground tabular-nums"
                >
                  {index + 1}
                </span>
                <div className="flex flex-col gap-1">
                  <Link href={courseHref(item.courseId)} className="link">
                    {item.title}
                  </Link>
                  <p className="text-sm leading-relaxed text-muted-foreground">{item.reason}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            {state.mode === "mock" ? "Demo mode: no AI model was called." : `Model: ${state.model}`}
          </p>
        </div>
      )}
    </Panel>
  );
}

function Question() {
  const [state, action, pending] = useActionState<AskState, FormData>(ask, {
    status: "idle",
    value: "",
  });
  return (
    <Panel
      id="ask"
      icon={MessageCircleQuestion}
      title="Ask about the catalog"
      description="The answer is built only from courses in the catalog."
      name="question"
      label="Your question"
      placeholder="e.g. Which course covers Docker?"
      minLength={3}
      maxLength={500}
      button="Ask"
      pendingLabel="Looking for an answer…"
      action={action}
      pending={pending}
      value={state.value}
      error={state.status === "error" ? state.error : undefined}
      fieldError={state.status === "error" ? state.fieldError : undefined}
    >
      {state.status === "done" && (
        <div className="flex flex-col gap-3">
          <p className="rounded-xl bg-secondary/50 p-4 leading-7 whitespace-pre-line">{state.answer}</p>
          {state.sources.length > 0 && <SourceList sources={state.sources} label="Sources" />}
        </div>
      )}
    </Panel>
  );
}

function Search() {
  const [state, action, pending] = useActionState<SearchState, FormData>(search, {
    status: "idle",
    value: "",
  });
  return (
    <Panel
      id="search"
      icon={SearchIcon}
      title="Search by meaning"
      description="Finds courses by what they are about, not only by exact words."
      name="q"
      label="Search"
      placeholder="e.g. containers and deployment"
      minLength={2}
      maxLength={200}
      button="Search"
      pendingLabel="Searching…"
      action={action}
      pending={pending}
      value={state.value}
      error={state.status === "error" ? state.error : undefined}
      fieldError={state.status === "error" ? state.fieldError : undefined}
    >
      {state.status === "done" &&
        (state.results.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing in the catalog is close enough to this query.</p>
        ) : (
          <SourceList sources={state.results} label={`Found ${state.results.length}`} />
        ))}
    </Panel>
  );
}

export function AssistantPanels() {
  return (
    <div className="flex flex-col gap-6">
      <Recommendations />
      <Question />
      <Search />
    </div>
  );
}
