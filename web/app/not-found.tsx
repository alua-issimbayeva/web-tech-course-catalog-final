import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-5 py-8">
      <p
        aria-hidden="true"
        className="text-[7rem] leading-[0.85] font-light tracking-[-0.07em] text-primary sm:text-[9rem]"
      >
        404
      </p>
      <h1 className="page-title text-3xl sm:text-4xl">Page not found</h1>
      <p className="text-muted-foreground">This page or course does not exist, or it was removed.</p>
      <Link href="/courses" className={buttonVariants({ size: "lg" })}>
        Go to the catalog
      </Link>
    </div>
  );
}
