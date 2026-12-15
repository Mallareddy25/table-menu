import Link from "next/link";
import { EmailCode } from "../EmailCode";

export default function Recover() {
  return (
    <main className="menu-page">
      <header className="menu-header"><h1>Reset owner password</h1></header>
      <EmailCode mode="reset">
        <p>Resetting your password signs you out on all devices.</p>
        <Link href="/owner/login">Back to sign in</Link>
      </EmailCode>
    </main>
  );
}
