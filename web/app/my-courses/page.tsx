import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { verifySession } from "@/lib/dal";
import { gql } from "@/lib/graphql";

export const metadata: Metadata = { title: "My courses" };

// One GraphQL query for everything on the page (FR-05). There is no student id
// in it: "me" is the owner of the token, so other people's enrollments cannot
// be asked for.
const MY_COURSES = `
  query MyCourses {
    me {
      student {
        name
        enrollments {
          id
          enrolledAt
          course { id title level credits }
        }
      }
    }
  }
`;

type MyCourses = {
  me: {
    student: {
      name: string;
      enrollments: {
        id: string;
        enrolledAt: string;
        course: { id: string; title: string; level: string; credits: number };
      }[];
    } | null;
  };
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

export default async function MyCoursesPage() {
  // before any streaming: a missing or expired session is a real 307 redirect
  const { token } = await verifySession("/my-courses");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">My courses</h1>
      <Suspense fallback={<Loading label="Loading your courses…" />}>
        <MyCoursesList token={token} />
      </Suspense>
    </div>
  );
}

async function MyCoursesList({ token }: { token: string }) {
  const { me } = await gql<MyCourses>(MY_COURSES, undefined, token);
  const enrollments = me.student?.enrollments ?? [];

  return (
    <>
      {!me.student ? (
        <p>This account has no student profile, so it has no enrollments.</p>
      ) : enrollments.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-center">
          <p>You are not enrolled in any course yet.</p>
          <Link href="/courses" className="underline">
            Browse the catalog
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {enrollments.map(({ id, enrolledAt, course }) => (
            <li key={id} className="rounded-lg border p-4">
              <Link href={`/courses/${course.id}`} className="text-lg font-semibold underline">
                {course.title}
              </Link>
              <p className="text-sm capitalize text-slate-600">
                {course.level} · {course.credits} credits · enrolled on{" "}
                {dateFormat.format(new Date(enrolledAt))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
