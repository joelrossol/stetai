import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { setupProblems, signInRequired } from "@/lib/server/env";

export const metadata: Metadata = { title: "Set up" };
export const dynamic = "force-dynamic";

/** Shown instead of the app until a deployed copy has what it needs. Names variables, never their values. */
export default function Setup() {
  const problems = signInRequired() ? setupProblems() : [];
  if (!problems.length) redirect("/");
  return (
    <main className="gate">
      <div className="gate-in">
        <div className="mark big">
          <span>
            Stet
            <i />
          </span>
        </div>
        <h1>Almost there</h1>
        <p>
          This copy of Stet stays closed until these are set in your Vercel project, under Settings, then Environment Variables.
          Redeploy after adding them.
        </p>
        <ul>
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="muted">The README has step-by-step instructions.</p>
      </div>
    </main>
  );
}
