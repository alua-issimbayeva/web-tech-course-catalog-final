import Link from "next/link";

/** UI table 5.4: a signed-in user without the role sees why, not a redirect loop. */
export function Forbidden() {
  return (
    <section className="flex max-w-xl flex-col gap-3">
      <h1 className="text-2xl font-bold">Insufficient permissions</h1>
      <p>This page is for the administrator. Your account can browse and study the courses.</p>
      <Link href="/courses" className="underline">
        Go to the catalog
      </Link>
    </section>
  );
}
