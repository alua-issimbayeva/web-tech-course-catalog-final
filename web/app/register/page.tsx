import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { getUser } from "@/lib/dal";
import { safeNext } from "@/lib/next-path";
import { RegisterForm } from "./RegisterForm";

export const metadata: Metadata = { title: "Register" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const { next } = await searchParams;
  if (await getUser()) redirect("/my-courses");

  return (
    <div className="surface mx-auto w-full max-w-md p-6 sm:p-10">
      <span className="mb-6 grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-[0_10px_24px_-10px_oklch(0.53_0.2_266/0.8)]">
        <GraduationCap aria-hidden className="size-6" />
      </span>
      <h1 className="page-title text-4xl sm:text-4xl">Create an account</h1>
      <p className="mt-2 text-muted-foreground">Enroll in courses and keep track of your progress.</p>
      <RegisterForm next={safeNext(next)} />
    </div>
  );
}
