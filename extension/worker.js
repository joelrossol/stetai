import { readTab, send } from "./shared.js";

const MENUS = [
  ["page", "Save this page to Stet", ["page"]],
  ["selection", "Save this passage to Stet", ["selection"]],
  ["link", "Save this link to Stet", ["link"]],
];

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  for (const [id, title, contexts] of MENUS) chrome.contextMenus.create({ id, title, contexts });
});

/** Says what happened, on the page where it happened. */
function toast(text, bad) {
  document.getElementById("stet-toast")?.remove();
  const t = document.createElement("div");
  t.id = "stet-toast";
  t.setAttribute("role", "status");
  t.textContent = text;
  t.style.cssText = `all:initial;position:fixed;z-index:2147483647;right:20px;bottom:20px;max-width:340px;padding:12px 18px;border-radius:99px;font:500 14px system-ui,sans-serif;color:${bad ? "#fff" : "#e9f0e9"};background:${bad ? "#a13a52" : "#1d2a22"};box-shadow:0 10px 30px rgb(0 0 0/.3)`;
  document.documentElement.append(t);
  setTimeout(() => t.remove(), 3200);
}

async function say(tabId, text, bad = false) {
  await chrome.action.setBadgeBackgroundColor({ color: bad ? "#a13a52" : "#2f6b47" });
  await chrome.action.setBadgeText({ text: bad ? "!" : "✓", tabId });
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: toast, args: [text, bad] });
  } catch {
    // Some pages, such as the Chrome Web Store, don't allow it. The badge still shows.
  }
}

async function save(tab, build) {
  try {
    const { existed } = await send(await build());
    await say(tab.id, existed ? "Already in Stet. Added to it." : "Saved to Stet");
  } catch (e) {
    await say(tab.id, e.message, true);
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === "link") return save(tab, async () => ({ url: info.linkUrl, title: info.selectionText ?? "" }));
  await save(tab, () => readTab(tab.id));
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === "save-page" && tab?.id) await save(tab, () => readTab(tab.id));
});
