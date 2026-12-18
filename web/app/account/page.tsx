import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { verifySession } from "@/lib/dal";
import { logout } from "./actions";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const { user } = await verifySession("/account");

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold">Account</h1>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        {user.name && (
          <>
            <dt className="text-slate-600">Name</dt>
            <dd>{user.name}</dd>
          </>
        )}
        <dt className="text-slate-600">E-mail</dt>
        <dd>{user.email}</dd>
        <dt className="text-slate-600">Role</dt>
        <dd>{user.role}</dd>
      </dl>
      <form action={logout}>
        <Button type="submit" variant="outline">
          Sign out
        </Button>
      </form>
    </div>
  );
}
