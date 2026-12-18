import "server-only";
import { apiJson } from "@/lib/api";
import { sessionToken } from "@/lib/dal";

type EnrollmentRow = { id: number; courseId: string };

/** The signed-in student's enrollment in this course, if any. */
export async function myEnrollmentId(courseId: string): Promise<number | null> {
  const session = await sessionToken();
  if (!session?.user.studentId) return null;
  const rows = await apiJson<EnrollmentRow[]>(`/students/${session.user.studentId}/enrollments`, {
    token: session.token,
  });
  return rows.find((row) => row.courseId === courseId)?.id ?? null;
}
