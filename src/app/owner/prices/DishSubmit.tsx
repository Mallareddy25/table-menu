"use client";

import type { CSSProperties } from "react";
import { useFormStatus } from "react-dom";

export default function DishSubmit({ editing, style }: { editing: boolean; style: CSSProperties }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      style={pending ? { ...style, opacity: 0.8, cursor: "wait" } : style}
    >
      <span aria-live="polite">
        {pending ? (editing ? "Saving…" : "Adding…") : (editing ? "Save changes" : "Add to menu")}
      </span>
    </button>
  );
}
