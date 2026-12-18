import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/dal";
import { safeNext } from "@/lib/next-path";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, reason } = await searchParams;
  // a signed-in user has nothing to do here
  if (await getUser()) redirect("/my-courses");

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-bold">Sign in</h1>
      {reason === "expired" && (
        <p role="alert" className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          Session expired. Please sign in again.
        </p>
      )}
      <LoginForm next={safeNext(next)} />
    </div>
  );
}
