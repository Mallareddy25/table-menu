export const steps = {
  new: { next: "accepted", label: "Accept order" },
  accepted: { next: "preparing", label: "Start preparing" },
  preparing: { next: "ready", label: "Mark ready" },
  ready: { next: "served", label: "Mark served" },
} as const;

export type ActiveStatus = keyof typeof steps;
export type Status = ActiveStatus | "served" | "cancelled";
