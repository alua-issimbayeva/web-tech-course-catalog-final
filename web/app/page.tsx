import Link from "next/link";

export default function Home() {
  return (
    <div className="flex max-w-2xl flex-col gap-4 py-6">
      <h1 className="text-3xl font-bold">Learn with video courses</h1>
      <p className="text-lg">
        Browse the catalog, enroll in a course, watch its video lessons and keep track of
        your progress. Not sure where to start? Ask the assistant for a recommendation.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/courses" className="rounded-md bg-blue-700 px-4 py-2 text-white hover:bg-blue-800">
          Browse courses
        </Link>
        <Link href="/register" className="rounded-md border px-4 py-2 hover:bg-slate-100">
          Create an account
        </Link>
      </div>
    </div>
  );
}
