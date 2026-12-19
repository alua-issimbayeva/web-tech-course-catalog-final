import { createElement } from "react";
import {
  Atom,
  BookOpen,
  Braces,
  Brain,
  CodeXml,
  Container,
  Database,
  Network,
  PenTool,
  Server,
  ShieldCheck,
  Sparkles,
  Workflow,
  type LucideIcon,
} from "lucide-react";

// first match wins: the order matters ("API Design" is about APIs, not design)
const RULES: [RegExp, LucideIcon][] = [
  [/react|next\.?js|frontend/, Atom],
  [/javascript|typescript/, Braces],
  [/html|css/, CodeXml],
  [/fastapi|backend|server/, Server],
  [/postgres|database|\bsql\b/, Database],
  [/\bapis?\b|\brest\b|graphql/, Network],
  [/secur/, ShieldCheck],
  [/\bai\b|llm/, Sparkles],
  [/docker|devops|\bci\b|deploy/, Container],
  [/distributed|cloud/, Workflow],
  [/machine learning|\bml\b|data science/, Brain],
  [/\bux\b|\bui\b|design|accessib/, PenTool],
];

/** A line icon that hints at what a course is about, picked from its title and id. */
export function CourseIcon({ title, id, className }: { title: string; id: string; className?: string }) {
  const text = `${title} ${id}`.toLowerCase();
  const icon = RULES.find(([pattern]) => pattern.test(text))?.[1] ?? BookOpen;
  return createElement(icon, { "aria-hidden": true, className, strokeWidth: 1.5 });
}
