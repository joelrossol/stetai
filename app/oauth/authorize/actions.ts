"use server";

import { redirect } from "next/navigation";
import { isOwner } from "@/lib/server/http";
import { getClient, issueCode, redirectMatches } from "@/lib/server/oauth";

/** Everything is checked again here, because what a form sends can't be trusted. */
async function checked(form: FormData) {
  if (!(await isOwner())) redirect("/login");
  const get = (k: string) => String(form.get(k) ?? "");
  const client = await getClient(get("client_id"));
  if (!client || !redirectMatches(client.redirectUris, get("redirect_uri")) || !/^[\w-]{43}$/.test(get("code_challenge")))
    throw new Error("This connection request isn’t valid.");
  const back = new URL(get("redirect_uri"));
  if (get("state")) back.searchParams.set("state", get("state"));
  return { client, back, redirectUri: get("redirect_uri"), challenge: get("code_challenge") };
}

export async function allow(form: FormData): Promise<void> {
  const { client, back, redirectUri, challenge } = await checked(form);
  back.searchParams.set("code", await issueCode(client.id, redirectUri, challenge));
  redirect(back.toString());
}

export async function deny(form: FormData): Promise<void> {
  const { back } = await checked(form);
  back.searchParams.set("error", "access_denied");
  redirect(back.toString());
}
