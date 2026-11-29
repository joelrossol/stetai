import { settings } from "./shared.js";

const $ = (id) => document.getElementById(id);
const saved = await settings();
$("url").value = saved.url;
$("token").value = saved.token;

const say = (text, bad = false) => {
  $("status").className = bad ? "bad" : "good";
  $("status").textContent = text;
};

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  let origin;
  try {
    const u = new URL($("url").value.trim());
    const local = ["localhost", "127.0.0.1"].includes(u.hostname);
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new Error();
    origin = u.origin;
  } catch {
    return say("Use an https:// address.", true);
  }
  // Chrome only allows this straight from a click, before anything else is waited for.
  const pattern = `${origin.replace(/:\d+$/, "")}/*`;
  const allowed = await chrome.permissions.request({ origins: [pattern] });
  if (!allowed) return say("Chrome needs your permission to reach that address.", true);
  const token = $("token").value.trim();
  try {
    // An empty request is refused either way. Which way says whether the token was accepted.
    const res = await fetch(`${origin}/api/capture`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (res.status === 401) return say("Stet didn't accept that token.", true);
    if (res.status !== 400) return say("That doesn't look like a Stet address.", true);
  } catch {
    return say("Couldn't reach that address.", true);
  }
  await chrome.storage.local.set({ url: origin, token });
  say("Connected");
});
