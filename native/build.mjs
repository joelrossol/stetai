// Builds the installed app: one page with everything in it, ready to publish as a Claude artifact.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { build } from "vite";

const root = path.join(import.meta.dirname, "..");
const here = (f) => path.join(import.meta.dirname, f);

/** The app brings its own version of these, wherever the screens ask for the web one. */
const SWAPS = new Map(
  Object.entries({
    "components/api.ts": "api.ts",
    "components/router.ts": "router.ts",
    "components/platform.ts": "platform.ts",
    "components/connections.tsx": "connections.tsx",
  }).map(([a, b]) => [path.join(root, a), here(b)]),
);

const out = await build({
  root,
  configFile: false,
  logLevel: "error",
  define: { "process.env.NODE_ENV": '"production"' },
  resolve: { alias: { "@": root } },
  oxc: { jsx: { runtime: "automatic" } },
  plugins: [
    {
      name: "swap",
      enforce: "pre",
      async resolveId(id, from, options) {
        const r = await this.resolve(id, from, { ...options, skipSelf: true });
        return r && SWAPS.has(r.id) ? SWAPS.get(r.id) : null;
      },
    },
  ],
  build: {
    write: false,
    target: "es2022",
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { input: here("main.tsx"), output: { format: "iife" } },
  },
});
const files = (Array.isArray(out) ? out[0] : out).output;
const js = files.find((f) => f.type === "chunk").code;
const css = files
  .filter((f) => f.fileName.endsWith(".css"))
  .map((f) => f.source)
  .join("\n");

const page = `<title>Stet Writing Studio</title>
<meta name="claude:viewport-fit-sides" content="cover">
<script type="application/json" id="claude-artifacts-manifest">{"permissions": ["full-access"]}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400..500&family=Playfair+Display:wght@700..800&family=Rubik:wght@400..600&display=swap">
<style>
${css.replace(/<\/style/gi, "<\\/style")}
</style>
<script>window.stetTheme=document.documentElement.dataset.theme||null;try{var t=localStorage.getItem("stet-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}</script>
<div id="stet"><div class="boot"><div class="mark big"><span>Stet<i></i></span></div></div></div>
<script>
${js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--")}
</script>
`;
mkdirSync(here("dist"), { recursive: true });
writeFileSync(here("dist/stet.html"), page);
console.log(
  `native/dist/stet.html  ${(page.length / 1024).toFixed(0)} KB (script ${(js.length / 1024).toFixed(0)}, styles ${(css.length / 1024).toFixed(0)})`,
);
