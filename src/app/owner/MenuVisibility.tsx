import Link from "next/link";
import type { accessFromEnrollment } from "@/lib/access";

export default function MenuVisibility({ access }: {
  access: ReturnType<typeof accessFromEnrollment>;
}) {
  if (access.visible) return null;

  return (
    <aside role="status" className="menu-card" style={{ display: "block", gridColumn: "1 / -1" }}>
      <strong>Customers can’t see this menu yet.</strong>
      <p>
        {access.activation === "pending"
          ? "The platform administrator needs to activate your restaurant. After activation, publish the menu to start your 14-day trial."
          : "Publish your QR menu to show available dishes and start your 14-day trial."}
      </p>
      <Link href="/owner/subscription">Check activation and publication settings →</Link>
    </aside>
  );
}
