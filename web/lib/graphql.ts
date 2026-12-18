import "server-only";
import { apiUrl } from "@/lib/api";

export type GraphQLError = {
  message: string;
  path?: (string | number)[];
};

export class GraphQLRequestError extends Error {
  constructor(readonly errors: GraphQLError[]) {
    super(errors.map((e) => e.message).join("; "));
    this.name = "GraphQLRequestError";
  }
}

/** A GraphQL request from the server; the token, if any, goes as Bearer. */
export async function gql<T>(
  query: string,
  variables?: Record<string, unknown>,
  token?: string,
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${apiUrl()}/graphql`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const body = (await res.json()) as { data: T | null; errors?: GraphQLError[] };
  // a query or resolver error arrives with status 200: res.ok is not enough
  if (body.errors?.length) throw new GraphQLRequestError(body.errors);
  return body.data as T;
}
