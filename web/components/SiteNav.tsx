import Link from "next/link";
import { GraduationCap, UserRound } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { getUser, type CurrentUser } from "@/lib/dal";

// white pill tabs; the current section gets a blue outline
const tabClass =
  "inline-flex items-center gap-1.5 rounded-2xl border border-border bg-card/90 px-4 py-2 text-sm whitespace-nowrap text-primary/80 transition hover:border-primary/40 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-[current=page]:border-primary aria-[current=page]:text-primary aria-[current=page]:shadow-[inset_0_0_0_1px_var(--primary)]";

const ctaClass =
  "inline-flex items-center gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-medium whitespace-nowrap text-primary-foreground shadow-[0_12px_28px_-12px_oklch(0.53_0.2_266/0.8)] transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

async function currentUser(): Promise<CurrentUser | null> {
  try {
    return await getUser();
  } catch {
    // the API is down: show the guest links instead of breaking every page
    return null;
  }
}

export async function SiteNav() {
  const user = await currentUser();

  return (
    <header className="pt-3 sm:pt-5">
      {/* the same width and padding as <main>, so the nav lines up with the page */}
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-3 px-4 sm:px-6"
      >
        <Link
          href="/"
          className="mr-2 inline-flex items-center gap-2.5 rounded-2xl py-1 pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground shadow-[0_8px_20px_-8px_oklch(0.53_0.2_266/0.8)]">
            <GraduationCap aria-hidden className="size-5" />
          </span>
          <span className="text-[1.05rem] font-semibold tracking-tight text-primary">
            Course Catalog
          </span>
        </Link>

        {/* on a phone the tabs get their own row and scroll sideways */}
        <div className="order-last -mx-1 flex w-full gap-1.5 overflow-x-auto px-1 pb-1 sm:order-none sm:mx-0 sm:w-auto sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          <NavLink href="/courses" className={tabClass}>
            Courses
          </NavLink>
          <NavLink href="/about" className={tabClass}>
            About
          </NavLink>
          {user && (
            <>
              <NavLink href="/my-courses" className={tabClass}>
                My courses
              </NavLink>
              <NavLink href="/assistant" className={tabClass}>
                Assistant
              </NavLink>
            </>
          )}
          {user?.role === "admin" && (
            <NavLink href="/admin/courses" className={tabClass}>
              Admin
            </NavLink>
          )}
        </div>

        <span className="ml-auto flex items-center gap-2">
          {user ? (
            <NavLink href="/account" className={tabClass}>
              <UserRound aria-hidden className="size-4" />
              <span className="max-w-40 truncate">{user.name ?? user.email}</span>
            </NavLink>
          ) : (
            <>
              <NavLink href="/login" className={tabClass}>
                Sign in
              </NavLink>
              <NavLink href="/register" className={ctaClass}>
                Register
              </NavLink>
            </>
          )}
        </span>
      </nav>
    </header>
  );
}
