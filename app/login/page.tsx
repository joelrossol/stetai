import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signInRequired } from "@/lib/server/env";
import { isOwner } from "@/lib/server/http";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!signInRequired() || (await isOwner())) redirect("/");
  const { next } = await searchParams;
  return (
    <main className="gate">
      <div className="gate-in">
        <div className="mark big">
          <span>
            Stet
            <i />
          </span>
        </div>
        <LoginForm next={next?.startsWith("/") && !next.startsWith("//") ? next : "/"} />
      </div>
    </main>
  );
}
