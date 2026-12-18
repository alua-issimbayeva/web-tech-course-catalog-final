import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p>This page or course does not exist, or it was removed.</p>
      <Link href="/courses" className="underline">
        Go to the catalog
      </Link>
    </div>
  );
}
