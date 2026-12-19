import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** UI table 5.4: a signed-in user without the role sees why, not a redirect loop. */
export function Forbidden() {
  return (
    <section className="surface mx-auto flex max-w-xl flex-col items-start gap-4 p-8">
      <span className="grid size-12 place-items-center rounded-2xl bg-secondary text-primary">
        <ShieldAlert aria-hidden className="size-6" strokeWidth={1.5} />
      </span>
      <h1 className="page-title text-3xl sm:text-4xl">Insufficient permissions</h1>
      <p className="text-muted-foreground">
        This page is for the administrator. Your account can browse and study the courses.
      </p>
      <Link href="/courses" className={buttonVariants({ size: "lg" })}>
        Go to the catalog
      </Link>
    </section>
  );
}
