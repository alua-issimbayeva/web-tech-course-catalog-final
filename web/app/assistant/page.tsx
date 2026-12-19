import type { Metadata } from "next";
import { verifySession } from "@/lib/dal";
import { AssistantPanels } from "./AssistantPanels";

export const metadata: Metadata = { title: "Assistant" };

/** UI-05: recommendations (AI-02), questions (AI-07) and search by meaning (AI-06). */
export default async function AssistantPage() {
  // signed-in users only, like the API routes behind it
  await verifySession("/assistant");
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <p className="eyebrow">AI helper</p>
        <h1 className="text-5xl leading-none font-normal tracking-[-0.05em] text-primary sm:text-7xl">
          Assistant
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Recommendations, answers and search over the course catalog. Up to 10 requests a
          minute.
        </p>
      </header>
      <AssistantPanels />
    </div>
  );
}
