import type { Metadata } from "next";
import { verifySession } from "@/lib/dal";
import { AssistantPanels } from "./AssistantPanels";

export const metadata: Metadata = { title: "Assistant" };

/** UI-05: recommendations (AI-02), questions (AI-07) and search by meaning (AI-06). */
export default async function AssistantPage() {
  // signed-in users only, like the API routes behind it
  await verifySession("/assistant");
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Assistant</h1>
        <p className="text-slate-700">
          Recommendations, answers and search over the course catalog. Up to 10 requests a
          minute.
        </p>
      </div>
      <AssistantPanels />
    </div>
  );
}
