import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isOwner } from "@/lib/server/http";
import { getClient, redirectMatches } from "@/lib/server/oauth";
import { allow, deny } from "./actions";

export const metadata: Metadata = { title: "Connect Claude" };

type Params = Record<string, string | undefined>;

export default async function Authorize({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  if (!(await isOwner()))
    redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${new URLSearchParams(p as Record<string, string>)}`)}`);
  const client = p.client_id ? await getClient(p.client_id) : null;
  const problem =
    !client || !p.redirect_uri || !redirectMatches(client.redirectUris, p.redirect_uri)
      ? "This connection request isn’t valid. Start again from Claude."
      : p.response_type !== "code" || p.code_challenge_method !== "S256" || !/^[\w-]{43}$/.test(p.code_challenge ?? "")
        ? "This connection request is missing a security step, so it was refused."
        : null;
  return (
    <main className="gate">
      <div className="gate-in">
        <div className="mark big">
          <span>
            Stet
            <i />
          </span>
        </div>
        {problem || !client ? (
          <p className="bad">{problem}</p>
        ) : (
          <>
            <h1>Connect {client.name}?</h1>
            <p>
              It will return to <b>{new URL(p.redirect_uri!).host}</b> and be able to:
            </p>
            <ul>
              <li>Read your pieces and saved library</li>
              <li>Save items and start new drafts</li>
              <li>Hand in reviews for you to accept or reject</li>
            </ul>
            <p className="muted">
              It can’t accept suggestions, change existing text, publish or delete anything. You can disconnect it in Settings.
            </p>
            <form className="gate-acts">
              {["client_id", "redirect_uri", "code_challenge", "state"].map((k) => (
                <input key={k} type="hidden" name={k} value={p[k] ?? ""} />
              ))}
              <button className="pill primary" formAction={allow}>
                Connect
              </button>
              <button className="pill line" formAction={deny}>
                Cancel
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
