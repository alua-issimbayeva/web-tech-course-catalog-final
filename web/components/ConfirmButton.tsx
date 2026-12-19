"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  label: string;
  /** asked before anything happens, for example "Cancel this enrollment?" */
  question: string;
  confirmLabel?: string;
  pending?: boolean;
  pendingLabel?: string;
  onConfirm: () => void;
};

/** A destructive action in two steps: the first click only asks (FR-06, FR-07). */
export function ConfirmButton({
  label,
  question,
  confirmLabel = "Yes",
  pending = false,
  pendingLabel = "Working…",
  onConfirm,
}: Props) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <Button variant="outline" onClick={() => setAsking(true)} disabled={pending}>
        {pending ? pendingLabel : label}
      </Button>
    );
  }
  return (
    <span
      role="group"
      aria-label={question}
      className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 py-1.5 pr-1.5 pl-3"
    >
      <span className="text-sm text-foreground">{question}</span>
      <Button
        variant="destructive"
        autoFocus
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
      <Button variant="outline" onClick={() => setAsking(false)}>
        No
      </Button>
    </span>
  );
}
