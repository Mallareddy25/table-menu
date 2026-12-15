import type { ReactNode } from "react";
import OwnerNavigation from "./OwnerNavigation";

export default function OwnerLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <OwnerNavigation />
      {children}
    </>
  );
}
