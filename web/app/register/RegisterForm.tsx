"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/FormField";
import { register } from "./actions";

export function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(register, undefined);
  const errors = state?.errors ?? {};

  return (
    // the browser checks required, type and length first (client validation);
    // the API checks everything again and its errors appear next to the fields
    <form action={action} className="mt-8 flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      <FormField
        name="name"
        label="Name"
        autoComplete="name"
        required
        minLength={2}
        maxLength={100}
        defaultValue={state?.values?.name}
        error={errors.name}
      />
      <FormField
        name="email"
        label="E-mail"
        type="email"
        autoComplete="email"
        required
        defaultValue={state?.values?.email}
        error={errors.email}
      />
      <FormField
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        minLength={15}
        maxLength={128}
        hint="15 to 128 characters. A few unrelated words make a good one."
        error={errors.password}
      />
      {state?.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} size="lg" className="mt-1 w-full">
        {pending ? "Creating the account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="link">
          Sign in
        </Link>
      </p>
    </form>
  );
}
