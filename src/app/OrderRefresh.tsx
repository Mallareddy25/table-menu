"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

export function OrderRefresh({ className }: { className: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (pending) return;

    function refreshIfVisible() {
      if (document.visibilityState === "visible" && navigator.onLine) {
        startTransition(() => router.refresh());
      }
    }

    const timer = window.setInterval(refreshIfVisible, 5000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("online", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("online", refreshIfVisible);
    };
  }, [pending, router, startTransition]);

  return (
    <button
      className={className}
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      Refresh
    </button>
  );
}

