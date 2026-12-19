import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { verifySession } from "@/lib/dal";
import { logout } from "./actions";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const { user } = await verifySession("/account");
  const initial = (user.name ?? user.email).trim().charAt(0).toUpperCase();

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <h1 className="page-title">Account</h1>
      <div className="surface flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="grid size-14 place-items-center rounded-2xl bg-primary text-2xl font-light text-primary-foreground"
          >
            {initial}
          </span>
          <span className="chip capitalize">{user.role}</span>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 border-t border-dashed border-border pt-6">
          {user.name && (
            <>
              <dt className="text-muted-foreground">Name</dt>
              <dd className="font-medium">{user.name}</dd>
            </>
          )}
          <dt className="text-muted-foreground">E-mail</dt>
          <dd className="font-medium break-all">{user.email}</dd>
          <dt className="text-muted-foreground">Role</dt>
          <dd className="font-medium">{user.role}</dd>
        </dl>
        <form action={logout}>
          <Button type="submit" variant="outline" size="lg">
            <LogOut aria-hidden />
            Sign out
          </Button>
        </form>
      </div>
    </div>
  );
}
