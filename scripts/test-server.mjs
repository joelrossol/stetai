/**
 * Starts the built app with a made-up password and an empty database, then checks sign-in, saving, tokens,
 * the Claude connector and its sign-in from the outside. Run "npm run build" first.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const root = path.join(import.meta.dirname, "..");
const PORT = 3450,
  B = `http://localhost:${PORT}`;
const pw = randomBytes(12).toString("base64url"),
  salt = randomBytes(16);
const hash = [
  "scrypt",
  16384,
  8,
  1,
  salt.toString("base64url"),
  scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString("base64url"),
].join(":");
const data = mkdtempSync(path.join(tmpdir(), "stet-test-"));
let ok = 0,
  bad = 0;
const check = (name, pass, extra = "") => {
  if (pass) ok++;
  else bad++;
  console.log(pass ? "  ok  " : "  FAIL", name, pass ? "" : extra);
};
const up = async (env) => {
  const p = spawn("npx", ["next", "start", "-p", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
      ANTHROPIC_API_KEY: "",
      STET_DATA_DIR: data,
      AUTH_PASSWORD_HASH: "",
      AUTH_SECRET: "",
      ...env,
    },
    stdio: "ignore",
    detached: true,
  });
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(B + "/robots.txt", { redirect: "manual" });
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  return p;
};
const down = async (p) => {
  process.kill(-p.pid);
  await new Promise((r) => setTimeout(r, 1200));
};

console.log("Not set up");
let p = await up({});
let r = await fetch(B + "/", { redirect: "manual" });
check(
  "app is closed until set up",
  r.status === 307 && r.headers.get("location").endsWith("/setup"),
  r.status + " " + r.headers.get("location"),
);
r = await fetch(B + "/api/bootstrap");
check("API is closed until set up", r.status === 503, r.status);
r = await (await fetch(B + "/setup")).text();
check("setup page names what's missing", r.includes("AUTH_PASSWORD_HASH") && r.includes("AUTH_SECRET"));
await down(p);

console.log("Set up");
p = await up({ AUTH_PASSWORD_HASH: hash, AUTH_SECRET: randomBytes(32).toString("base64url") });
r = await fetch(B + "/pieces", { redirect: "manual" });
check(
  "signed out goes to sign-in and back",
  r.headers.get("location")?.endsWith("/login?next=%2Fpieces"),
  r.headers.get("location"),
);
r = await fetch(B + "/api/bootstrap");
check("API needs sign-in", r.status === 401);
r = await fetch(B + "/api/export");
check("export needs sign-in", r.status === 401);
r = await fetch(B + "/api/mcp", {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
  body: "{}",
});
check(
  "connector needs a token and says where to get one",
  r.status === 401 &&
    /resource_metadata="http:\/\/localhost:3450\/\.well-known\/oauth-protected-resource\/api\/mcp"/.test(
      r.headers.get("www-authenticate") ?? "",
    ),
  r.status + " " + r.headers.get("www-authenticate"),
);
for (const [n, u] of [
  ["capture", "/api/capture"],
  ["bridge", "/api/bridge/next"],
]) {
  r = await fetch(B + u, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer nope" },
    body: "{}",
  });
  check(`${n} refuses a made-up token`, r.status === 401, r.status);
}

// Sign in the way the form does.
const page = await (await fetch(B + "/login")).text();
const fields = [...page.matchAll(/<input type="hidden"[^>]*name="([^"]+)"(?:[^>]*value="([^"]*)")?/g)].map((m) => [
  m[1],
  (m[2] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&"),
]);
const login = async (password, ip = "10.1.1.1") => {
  const f = new FormData();
  for (const [k, v] of fields) f.append(k, v);
  f.set("password", password);
  f.set("next", "/");
  return fetch(B + "/login", { method: "POST", body: f, redirect: "manual", headers: { "x-forwarded-for": ip, origin: B } });
};
r = await login("wrong");
check(
  "wrong password sets no session",
  !(r.headers.get("set-cookie") ?? "").includes("stet_session="),
  r.headers.get("set-cookie"),
);
r = await login(pw);
const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
check("right password signs in", cookie.startsWith("stet_session="), r.status + " " + (await r.text()).slice(0, 200));
check(
  "session cookie is HttpOnly, Secure and SameSite",
  /HttpOnly/i.test(r.headers.get("set-cookie")) &&
    /Secure/i.test(r.headers.get("set-cookie")) &&
    /SameSite=lax/i.test(r.headers.get("set-cookie")),
);
for (let i = 0; i < 9; i++) await login("wrong" + i, "10.9.9.9");
r = await login(pw, "10.9.9.9");
check("too many tries locks that address out", !(r.headers.get("set-cookie") ?? "").includes("stet_session="));
const H = { cookie, "Content-Type": "application/json" };
r = await fetch(B + "/api/bootstrap", { headers: { cookie } });
check("signed in can load", r.status === 200, r.status);
r = await fetch(B + "/api/bootstrap", { headers: { cookie: cookie.slice(0, -3) + "abc" } });
check("a tampered session is refused", r.status === 401);
r = await fetch(B + "/api/pieces", { method: "POST", headers: { ...H, "sec-fetch-site": "cross-site" }, body: "{}" });
check("changes from other sites are refused", r.status === 403, r.status);
r = await fetch(B + "/api/pieces", { method: "POST", headers: { ...H, origin: "https://evil.example" }, body: "{}" });
check("changes with another origin are refused", r.status === 403, r.status);

const J = async (u, o = {}) => {
  const x = await fetch(B + u, {
    ...o,
    headers: { ...H, ...(o.headers ?? {}) },
    body: o.body ? JSON.stringify(o.body) : undefined,
    method: o.method ?? (o.body ? "POST" : "GET"),
  });
  return { status: x.status, data: await x.json().catch(() => null), headers: x.headers };
};

// An earlier version of Stet kept its samples in the database. These put some there the way it did.
const sample = JSON.parse(readFileSync(path.join(root, "lib/sample/sample.json"), "utf8"));
const inline = (x) =>
  x
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((t) =>
      t.startsWith("*") ? { type: "text", text: t.slice(1, -1), marks: [{ type: "italic" }] } : { type: "text", text: t },
    );
const sampleDoc = (blocks) => ({
  type: "doc",
  content: blocks.length
    ? blocks.map((b) =>
        b.t === "h2"
          ? { type: "heading", attrs: { level: 2 }, content: inline(b.x) }
          : { type: "paragraph", content: inline(b.x) },
      )
    : [{ type: "paragraph" }],
});
const fill = async (pieces, saved) => {
  const made = { pieces: [], saved: [], folders: [], labels: [], research: "" };
  const folders = new Map();
  for (const f of sample.folders) {
    const x = (await J("/api/folders", { body: { name: f.name, parentId: folders.get(f.parent) ?? null } })).data;
    folders.set(f.key, x.id);
    made.folders.push(x.id);
  }
  for (const p of sample.pieces.slice(0, pieces)) {
    const { title, type, status, labels, dek, work, due, published: publishedAt } = p;
    const folderId = folders.get(p.folder) ?? null;
    const x = await J("/api/pieces", {
      body: { title, type, status, labels, dek, work, due, publishedAt, folderId, doc: sampleDoc(p.blocks) },
    });
    made.pieces.push(x.data.id);
  }
  for (const s of sample.saved.slice(0, saved)) made.saved.push((await J("/api/saved", { body: s })).data.saved.id);
  made.labels = (await J("/api/bootstrap")).data.labels.map((l) => l.id);
  return made;
};
const asSamples = async (made) => {
  const file = createClient({ url: `file:${path.join(data, "stet.db")}` });
  await file.execute("UPDATE pieces SET updated_at = substr(updated_at, 1, 10) || 'T16:00:00.000Z'");
  await file.execute({ sql: "INSERT INTO settings (key, value) VALUES ('samples', ?)", args: [JSON.stringify(made)] });
  await file.execute("DELETE FROM settings WHERE key = 'started'");
  file.close();
};
const bootstrap = async () => (await J("/api/bootstrap")).data;

console.log("Starting");
let a = await bootstrap();
check("a new studio hasn't started, and has nothing made up in it", !a.started && !a.demo && !a.samples && !a.pieces.length);
await J("/api/seed", { method: "POST" });
check("there's no way to put the demo in the database", !(await bootstrap()).pieces.length);
r = await fetch(B + "/api/start", { method: "POST" });
check("starting needs sign-in", r.status === 401, r.status);
r = await fetch(B + "/api/start", { method: "POST", headers: { ...H, "sec-fetch-site": "cross-site" } });
check("another site can't start it", r.status === 403 && !(await bootstrap()).started, r.status);
let made = await fill(3, 2);
await asSamples(made);
a = await bootstrap();
check("samples alone don't count as starting", !a.started && a.samples && a.pieces.length === 3, JSON.stringify(a.started));
await J(`/api/pieces/${made.pieces[0]}`, { method: "PATCH", body: { title: "Reworked sample" } });
check("working on a sample doesn't either", !(await bootstrap()).started);
a = await J("/api/start", { method: "POST" });
check(
  "starting keeps a sample that was worked on, in the Trash",
  a.status === 200 && a.data.trashed === 1,
  JSON.stringify(a.data),
);
a = await bootstrap();
check(
  "and takes the rest out",
  a.started && !a.samples && a.pieces.length === 1 && a.pieces[0].deletedAt && !a.saved.length && !a.folders.length,
  JSON.stringify([a.started, a.samples, a.pieces.length, a.saved.length, a.folders.length]),
);
a = await J("/api/start", { method: "POST" });
check("starting again changes nothing", a.status === 200 && a.data.trashed === 0);
await J(`/api/pieces/${made.pieces[0]}`, { method: "DELETE" });
a = await bootstrap();
check("an empty studio that has started stays started", a.started && a.pieces.length === 0);

console.log("Pieces");
made = await fill(19, 12);
a = await bootstrap();
check("a full studio loads", a.pieces.length === 19 && a.saved.length === 12, `${a.pieces.length} ${a.saved.length}`);
a = await J("/api/pieces", {
  body: {
    title: "Brought",
    type: "criticism",
    status: "Revising",
    dek: "D",
    kicker: "K",
    work: "W",
    issue: "4",
    due: "2030-01-02",
  },
});
check(
  "a piece keeps everything it's made with",
  a.status === 200 &&
    ["Revising", "D", "K", "W", "4", "2030-01-02", null].join() ===
      [a.data.status, a.data.dek, a.data.kicker, a.data.work, a.data.issue, a.data.due, a.data.publishedAt].join(),
  JSON.stringify(a.data).slice(0, 300),
);
await J(`/api/pieces/${a.data.id}`, { method: "PATCH", body: { deleted: true } });
await J(`/api/pieces/${a.data.id}`, { method: "DELETE" });
let pc = (await J("/api/pieces", { body: { title: "T", type: "blog" } })).data;
const doc = (t) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
a = await J(`/api/pieces/${pc.id}`, { method: "PATCH", body: { doc: doc("one"), rev: 1 } });
check("saves", a.status === 200 && a.data.rev === 2 && a.data.words === 1);
a = await J(`/api/pieces/${pc.id}`, { method: "PATCH", body: { doc: doc("stale"), rev: 1 } });
check("an old copy can't overwrite a newer one", a.status === 409 && a.data.data.rev === 2);
await J(`/api/pieces/${pc.id}/versions`, { method: "POST" });
await J(`/api/pieces/${pc.id}`, { method: "PATCH", body: { doc: doc("two words"), rev: 2 } });
let vs = (await J(`/api/pieces/${pc.id}/versions`)).data;
a = await J(`/api/pieces/${pc.id}/versions/${vs[0].id}`, { method: "POST" });
check(
  "restoring brings text back and keeps what was there",
  a.data.doc.content[0].content[0].text === "one" && (await J(`/api/pieces/${pc.id}/versions`)).data.length === 2,
);
a = await J("/api/search?q=harbormaster");
check(
  "full-text search finds it",
  a.data.some((h) => h.kind === "piece"),
);
a = await J("/api/search?q=" + encodeURIComponent('" OR 1=1 --'));
check("odd searches don't break", a.status === 200, a.status);
a = await J("/api/match", {
  body: { text: "Commercial breaks used to force writers to hurt a character in the middle of the hour." },
});
check(
  "library matching works without AI",
  a.data.length > 0 && a.data[0].highlights.length > 0,
  JSON.stringify(a.data).slice(0, 200),
);
a = await J(`/api/pieces/${pc.id}`, { method: "DELETE" });
check("erasing needs the Trash first", a.status === 400);
await J(`/api/pieces/${pc.id}`, { method: "PATCH", body: { deleted: true } });
a = await J(`/api/pieces/${pc.id}`, { method: "DELETE" });
check("erases from the Trash", a.status === 200);
r = await fetch(B + "/api/export", { headers: { cookie } });
const zip = Buffer.from(await r.arrayBuffer());
check(
  "download everything makes a zip",
  zip.slice(0, 2).toString() === "PK" && zip.includes("pieces/criticism/television/the-second-act-problem.md"),
  zip.length,
);
const up1 = async (bytes, type, name) => {
  const f = new FormData();
  f.set("file", new File([bytes], name, { type }));
  const x = await fetch(B + "/api/files", { method: "POST", headers: { cookie }, body: f });
  return { status: x.status, data: await x.json() };
};
a = await up1(Buffer.from("<svg onload=alert(1)>"), "image/png", "x.png");
check("only real pictures can be uploaded", a.status === 415, a.status);
a = await up1(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
  "image/png",
  "x.png",
);
check("pictures upload", a.status === 200);
r = await fetch(B + a.data.url);
check("pictures are private", r.status === 401);
for (const u of [
  "http://127.0.0.1:3450/",
  "http://localhost/",
  "http://169.254.169.254/latest/meta-data",
  "http://[::1]/",
  "file:///etc/passwd",
  "http://10.0.0.1/",
]) {
  a = await J("/api/saved", { body: { fetch: u } });
  check(`won't fetch ${u}`, a.status >= 400 && a.status < 500, a.status + JSON.stringify(a.data));
}
a = await J("/api/saved", { body: { title: "x", url: "javascript:alert(1)", image: "data:text/html,x" } });
check("unsafe addresses are dropped", a.data.saved.url === "" && a.data.saved.image === null);

console.log("Tokens");
const tok = {};
for (const s of ["claude", "bridge", "capture"]) tok[s] = (await J("/api/tokens", { body: { name: s, scope: s } })).data.token;
const T = (t, u, b = {}) =>
  fetch(B + u, {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify(b),
  });
check(
  "extension token can save",
  (
    await T(tok.capture, "/api/capture", {
      url: "https://example.com/a?utm_source=x#frag",
      title: "A page",
      text: "Words here.",
      highlight: "Words",
    })
  ).status === 200,
);
a = (await J("/api/bootstrap")).data.saved[0];
check("tracking is stripped from addresses", a.url === "https://example.com/a", a.url);
check("extension token can't use the connector", (await T(tok.capture, "/api/mcp")).status === 401);
check("extension token can't be a bridge", (await T(tok.capture, "/api/bridge/next")).status === 401);
check("bridge token can't save", (await T(tok.bridge, "/api/capture", { url: "https://e.com" })).status === 401);
check(
  "no token opens the owner's API",
  (await fetch(B + "/api/bootstrap", { headers: { Authorization: `Bearer ${tok.claude}` } })).status === 401,
);

console.log("Connector with a token");
const connect = async (token) => {
  const c = new Client({ name: "test", version: "1" });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(B + "/api/mcp"), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return c;
};
const c = await connect(tok.claude);
const tools = (await c.listTools()).tools.map((t) => t.name);
check("offers its tools", tools.length === 11 && tools.includes("submit_result"), tools.join());
check(
  "offers nothing that deletes, publishes or accepts",
  !tools.some((t) => /delete|remove|publish|accept|update|edit/.test(t)),
  tools.join(),
);
const call = async (name, args = {}) => {
  const x = await c.callTool({ name, arguments: args });
  const t = x.content[0].text;
  try {
    return { err: x.isError, data: JSON.parse(t), text: t };
  } catch {
    return { err: x.isError, text: t };
  }
};
let L = (await call("list_pieces")).data;
const main = L.find((x) => x.title === "The Second Act Problem");
check("lists pieces", Boolean(main));
check("reads a piece as Markdown", (await call("read_piece", { id: main.id })).text.includes("## What a second act is for"));
check(
  "reads a piece as numbered blocks",
  (await call("read_piece", { id: main.id, format: "numbered" })).text.includes("[0] Somewhere"),
);
check("searches", (await call("search", { query: "harbormaster" })).data.length > 0);
const d = (await call("create_draft", { title: "From Claude", markdown: "Hello *there*.\n\n## Part two\n\n- a\n- b" })).data;
a = (await J(`/api/pieces/${d.id}`)).data;
check(
  "starts a draft",
  a.doc.content.map((n) => n.type).join() === "paragraph,heading,bulletList",
  JSON.stringify(a.doc).slice(0, 200),
);
check("saves to the library", (await call("save_item", { title: "Found", highlights: ["A line"] })).data.alreadyThere === false);
check(
  "won't fetch private addresses for Claude either",
  (await call("save_item", { url: "http://169.254.169.254/" })).err === true,
);
a = (await J("/api/jobs", { body: { kind: "review", pieceId: main.id, desk: "copy" } })).data;
check("with nothing connected, a review waits for Claude", a.status === "queued" && a.runner === "connector", JSON.stringify(a));
const q = (await call("list_requests")).data;
check("Claude can see what's waiting", q.length === 1 && q[0].what === "Copy edit review", JSON.stringify(q));
const g = await call("get_request", { id: q[0].id });
check(
  "Claude gets instructions, text and the form",
  g.text.includes("COPY EDIT") && g.text.includes("[0] Somewhere") && g.text.includes('"findings"'),
);
let s = await call("submit_result", { id: q[0].id, result: { nope: 1 } });
check("a malformed answer is refused with a reason", s.err === true && /form/.test(s.text), s.text);
const F = (o) => ({
  category: "Mechanics and style",
  rating: "Must fix",
  tone: "error",
  label: "Spelling",
  why: "Misspelled.",
  block: 5,
  joins_to: null,
  quote: "",
  action: "replace",
  text: "",
  alternatives: [],
  scale: null,
  saved_id: null,
  ...o,
});
s = await call("submit_result", {
  id: q[0].id,
  result: {
    summary: "ok",
    findings: [
      F({ quote: "recieved", text: "received" }),
      F({ quote: "words that aren't there", text: "x" }),
      F({ block: 11, quote: "water let him do", text: "sea let him do" }),
    ],
  },
});
check("keeps real changes; drops invented ones and changes to quotations", s.data.findings === 1 && s.data.dropped === 2, s.text);
s = await call("submit_result", { id: q[0].id, result: { summary: "", findings: [] } });
check("a finished request can't be handed in twice", s.err === true);
await c.close();

console.log("Connector with sign-in (OAuth)");
const meta = await (await fetch(B + "/.well-known/oauth-protected-resource/api/mcp")).json();
check("says where to sign in", meta.resource === B + "/api/mcp" && meta.authorization_servers[0] === B, JSON.stringify(meta));
const as = await (await fetch(B + "/.well-known/oauth-authorization-server")).json();
check("requires PKCE", as.code_challenge_methods_supported.join() === "S256");
const reg = (uris) =>
  fetch(as.registration_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: uris }),
  });
check("other sites can't register", (await reg(["https://evil.example/cb"])).status === 400);
check("look-alike sites can't register", (await reg(["https://claude.ai.evil.example/cb"])).status === 400);
check("plain http can't register", (await reg(["http://claude.ai/cb"])).status === 400);
const cb = "https://claude.ai/api/mcp/auth_callback",
  cl = await (await reg([cb])).json();
check("Claude can register", Boolean(cl.client_id));
const ver = randomBytes(32).toString("base64url"),
  chal = createHash("sha256").update(ver).digest("base64url");
const authUrl = (o = {}) =>
  `${B}/oauth/authorize?` +
  new URLSearchParams({
    client_id: cl.client_id,
    redirect_uri: cb,
    response_type: "code",
    code_challenge: chal,
    code_challenge_method: "S256",
    state: "st8",
    ...o,
  });
r = await fetch(authUrl(), { redirect: "manual" });
check("approval needs sign-in first", r.status === 307 && r.headers.get("location").includes("/login?next="), r.status);
let html = await (await fetch(authUrl(), { headers: { cookie } })).text();
check("shows what it would allow", html.includes("Connect") && html.includes("claude.ai"));
check(
  "refuses another callback",
  (await (await fetch(authUrl({ redirect_uri: "https://claude.ai/other" }), { headers: { cookie } })).text()).includes("valid"),
);
check(
  "refuses without PKCE",
  (await (await fetch(authUrl({ code_challenge_method: "plain" }), { headers: { cookie } })).text()).includes("security step"),
);
const formHtml = html.match(/<form[\s\S]*?<\/form>/)[0];
const hid = [...formHtml.matchAll(/<input type="hidden"[^>]*?name="([^"]+)"(?:[^>]*?value="([^"]*)")?/g)].map((m) => [
  m[1],
  (m[2] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&"),
]);
const btn = [...formHtml.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
const actName = btn[0].match(/name="([^"]+)"/)?.[1];
const ff = new FormData();
for (const [k, v] of hid) if (!k.startsWith("$ACTION")) ff.append(k, v);
for (const [k, v] of hid) if (k.startsWith("$ACTION")) ff.append(k, v);
if (actName) ff.append(actName, "");
r = await fetch(authUrl(), { method: "POST", body: ff, headers: { cookie, origin: B }, redirect: "manual" });
const loc = r.headers.get("location") ?? "";
const code = loc ? new URL(loc, B).searchParams.get("code") : null;
check(
  "approving returns a code to Claude",
  loc.startsWith(cb) && Boolean(code) && loc.includes("state=st8"),
  r.status + " " + loc + " " + btn.join(),
);
const token = (o) => fetch(as.token_endpoint, { method: "POST", body: new URLSearchParams(o) });
check(
  "the code is useless without the verifier",
  (
    await token({
      grant_type: "authorization_code",
      code: code ?? "",
      client_id: cl.client_id,
      redirect_uri: cb,
      code_verifier: "wrong",
    })
  ).status === 400,
);
// A failed try uses the code up, so approve again.
r = await fetch(authUrl(), {
  method: "POST",
  body: (() => {
    const f = new FormData();
    for (const [k, v] of ff) f.append(k, v);
    return f;
  })(),
  headers: { cookie, origin: B },
  redirect: "manual",
});
const code2 = new URL(r.headers.get("location") ?? "x:/", B).searchParams.get("code");
let t1 = await (
  await token({
    grant_type: "authorization_code",
    code: code2 ?? "",
    client_id: cl.client_id,
    redirect_uri: cb,
    code_verifier: ver,
  })
).json();
check("code and verifier give tokens", Boolean(t1.access_token && t1.refresh_token), JSON.stringify(t1));
check(
  "a code works once",
  (
    await token({
      grant_type: "authorization_code",
      code: code2 ?? "",
      client_id: cl.client_id,
      redirect_uri: cb,
      code_verifier: ver,
    })
  ).status === 400,
);
if (t1.access_token) {
  const c2 = await connect(t1.access_token);
  check("Claude can connect after signing in", (await c2.listTools()).tools.length === 11);
  await c2.close();
}
const t2 = await (await token({ grant_type: "refresh_token", refresh_token: t1.refresh_token, client_id: cl.client_id })).json();
check("refreshing gives new tokens", Boolean(t2.access_token));
check(
  "an old refresh token stops working",
  (await token({ grant_type: "refresh_token", refresh_token: t1.refresh_token, client_id: cl.client_id })).status === 400,
);
check("a refresh token isn't an access token", (await T(t2.refresh_token, "/api/mcp")).status === 401);
const list = (await J("/api/tokens")).data;
const conn = list.find((x) => x.kind === "refresh");
check("the connection shows in Settings", Boolean(conn));
check("tokens can't be read back", !JSON.stringify(list).includes(tok.claude) && !JSON.stringify(list).includes("hash"));
await J(`/api/tokens/${conn.id}`, { method: "DELETE" });
check("disconnecting ends it at once", (await T(t2.access_token, "/api/mcp")).status === 401);

console.log("Samples among your own work");
await asSamples(made);
a = await bootstrap();
check("your own work counts as having started", a.started && a.samples);
await J(`/api/pieces/${main.id}`, { method: "PATCH", body: { title: "Mine now" } });
a = await J("/api/samples", { method: "DELETE" });
check("keeps a sample that was worked on, in the Trash", a.data?.trashed === 1, JSON.stringify(a.data));
a = (await J("/api/bootstrap")).data;
check(
  "leaves only what isn't a sample",
  a.pieces
    .map((x) => x.title)
    .sort()
    .join() === "From Claude,Mine now" &&
    a.samples === false &&
    a.folders.length === 0 &&
    a.research.length === 0,
  JSON.stringify(a.pieces.map((x) => x.title)),
);
check(
  "keeps saved items that aren't samples",
  a.saved.length > 0 && !a.saved.some((x) => x.title === "Act Breaks Without Breaks"),
);
check("there's nothing to remove twice", (await J("/api/samples", { method: "DELETE" })).status === 404);

await down(p);
rmSync(data, { recursive: true, force: true });
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
