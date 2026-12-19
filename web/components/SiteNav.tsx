import Link from "next/link";
import { getUser, type CurrentUser } from "@/lib/dal";

const linkClass =
  "rounded-md px-3 py-2 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600";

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
    <header className="border-b border-slate-200">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-6xl flex-wrap items-center gap-1 px-4 py-3 sm:px-6"
      >
        <Link href="/" className={`${linkClass} font-semibold`}>
          Course Catalog
        </Link>
        <Link href="/courses" className={linkClass}>
          Courses
        </Link>
        <Link href="/about" className={linkClass}>
          About
        </Link>
        {user && (
          <>
            <Link href="/my-courses" className={linkClass}>
              My courses
            </Link>
            <Link href="/assistant" className={linkClass}>
              Assistant
            </Link>
          </>
        )}
        {user?.role === "admin" && (
          <Link href="/admin/courses" className={linkClass}>
            Admin
          </Link>
        )}
        <span className="ml-auto flex gap-1">
          {user ? (
            <Link href="/account" className={linkClass}>
              {user.name ?? user.email}
            </Link>
          ) : (
            <>
              <Link href="/login" className={linkClass}>
                Sign in
              </Link>
              <Link href="/register" className={linkClass}>
                Register
              </Link>
            </>
          )}
        </span>
      </nav>
    </header>
  );
}
