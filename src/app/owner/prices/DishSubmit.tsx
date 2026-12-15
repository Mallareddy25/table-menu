"use client";

import type { ComponentProps, CSSProperties } from "react";
import { useFormStatus } from "react-dom";

export default function DishSubmit({ editing, style }: { editing: boolean; style: CSSProperties }) {
  return (
    <SaveButton type="submit" style={style} busyLabel={editing ? "Saving…" : "Adding…"}>
      {editing ? "Save changes" : "Add to menu"}
    </SaveButton>
  );
}

export function SaveButton({ busyLabel = "Saving…", children, style, ...props }:
  ComponentProps<"button"> & { busyLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      {...props}
      disabled={pending}
      aria-busy={pending}
      style={pending ? { ...style, opacity: 0.8, cursor: "wait" } : style}
    >
      <span aria-live="polite">
        {pending ? busyLabel : children}
      </span>
    </button>
  );
}
