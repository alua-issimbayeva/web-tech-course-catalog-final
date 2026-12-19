import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { getUser } from "@/lib/dal";
import { safeNext } from "@/lib/next-path";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, reason } = await searchParams;
  // a signed-in user has nothing to do here
  if (await getUser()) redirect("/my-courses");

  return (
    <div className="surface mx-auto w-full max-w-md p-6 sm:p-10">
      <span className="mb-6 grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-[0_10px_24px_-10px_oklch(0.53_0.2_266/0.8)]">
        <GraduationCap aria-hidden className="size-6" />
      </span>
      <h1 className="page-title text-4xl sm:text-4xl">Sign in</h1>
      <p className="mt-2 text-muted-foreground">Welcome back. Continue where you left off.</p>
      {reason === "expired" && (
        <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Session expired. Please sign in again.
        </p>
      )}
      <LoginForm next={safeNext(next)} />
    </div>
  );
}
