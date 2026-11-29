import { readTab, send, settings } from "./shared.js";

const $ = (id) => document.getElementById(id);
let page = null;

async function start() {
  const { url, token } = await settings();
  if (!url || !token) {
    await chrome.runtime.openOptionsPage();
    window.close();
    return;
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    page = await readTab(tab.id);
    $("title").textContent = page.title;
    $("source").textContent = [page.source, page.at && `at ${page.at}`].filter(Boolean).join(", ");
    if (page.highlight && page.highlight !== page.title) {
      $("highlight").hidden = false;
      $("highlight").textContent = page.highlight.length > 220 ? `${page.highlight.slice(0, 217)}…` : page.highlight;
    }
    $("save").disabled = false;
    $("note").focus();
  } catch {
    $("title").textContent = "This page can't be saved";
    $("source").textContent = "Chrome doesn't let extensions read it.";
  }
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!page) return;
  $("save").disabled = true;
  $("status").className = "";
  $("status").textContent = "Saving";
  try {
    const labels = $("labels")
      .value.split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const { existed } = await send({ ...page, note: $("note").value.trim(), labels });
    $("status").textContent = existed ? "Already in Stet. Added to it." : "Saved";
    setTimeout(() => window.close(), 900);
  } catch (err) {
    $("status").className = "bad";
    $("status").textContent = err.message;
    $("save").disabled = false;
  }
});

await start();
