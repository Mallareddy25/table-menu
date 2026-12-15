import Link from "next/link";
import { EmailCode } from "../EmailCode";

export default function RegisterPage() {
  return (
    <main className="menu-page">
      <header className="menu-header">
        <h1>Create restaurant account</h1>
      </header>
      <EmailCode mode="register">
        <p>Set up your profile and menu for free. Registration won’t start your trial.</p>
        <Link href="/owner/login">Already registered? Sign in</Link>
      </EmailCode>
    </main>
  );
}
