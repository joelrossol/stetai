# Stet

A private writing studio for one person. You write in it, keep what you read in it, and have Claude review your work the way an editor would: every change is marked in place, with a reason, and nothing changes until you accept it.

*Stet* is the proofreader's mark for "let it stand."

![Copy edit: each change is marked in the text with a card to accept or reject it](docs/review.png)

- [What it does](#what-it-does)
- [The demo](#the-demo)
- [Try it on your computer](#try-it-on-your-computer)
- [Put it on Vercel](#put-it-on-vercel)
- [Connect Claude](#connect-claude)
- [Add the browser extension](#add-the-browser-extension)
- [The installed Claude app](#the-installed-claude-app)
- [Where your writing lives](#where-your-writing-lives)
- [How it works](#how-it-works)
- [Settings reference](#settings-reference)
- [If something goes wrong](#if-something-goes-wrong)
- [Known limits](#known-limits)

## What it does

### Write

![The editor, with the piece's headings in an outline on the left](docs/write.png)

- **Outline.** The left column lists the headings in your piece. Click one to jump there and start typing. It follows you as you scroll and updates as you write. It comes only from your text. Hide it with ✕.
- **Piece types.** Blog post, newspaper article, newsletter and criticism each have their own page layout, and their own idea of which reviews matter most.
- **Formatting.** Headings, lists, quotes, links, images with captions, pull quotes, footnotes, and embeds of videos and posts you've saved. Type `/` for a menu.
- **Find source.** Select a claim and choose *Find source*. Stet looks in your saved library first, then Claude can search the web.
- **Lock.** Select text and choose *Lock*. Reviews can't change it. Direct quotations are always locked.
- **Saving.** It saves as you type. A version is kept before every review and whenever you press ⌘S, and any version can be read or restored.
- **Export.** Markdown, HTML, or newsletter HTML with inline styles. *Download everything* gives you the whole studio as a zip of Markdown files, pictures and a readable list.

### Review

| Review | The question it asks |
| --- | --- |
| **Argument** | Is the premise clear, and does the piece prove it? |
| **Flow** | Does each paragraph follow from the last? Each join is marked, with a bridging sentence for weak ones. |
| **Prose** | Who is it for, does it hook them, is it a pleasure? Includes reader level and other openings to try. |
| **Evidence** | Would a fact-checker pass it? |
| **Fairness and risk** | Is it fair, and is it safe to publish? |
| **Worth publishing** | Is it new, and why now? |
| **Copy edit** | Grammar, style and wordiness |
| **Full editorial report** | All 18 checks a senior editor would make, each rated |
| **Editor's letter** | One page about the whole piece. Changes nothing. |

![Flow: each join between paragraphs is marked, with a suggested bridge](docs/flow.png)

On every suggestion you can **accept**, **reject**, **edit**, see **alternatives**, ask for something else, or **just flag** it for later. Keys: `A` accept, `R` reject, `J`/`K` next and previous, `V` alternatives, `E` edit, `F` flag, `U` undo. Reject the same kind of style edit twice and Stet offers to add it to your house style.

Stet checks Claude's work before showing it to you. A suggestion is dropped if the words it would change aren't in your piece, appear more than once where it points, or are inside a quotation or locked text. The review tells you how many were left out. If you keep writing after a review, suggestions follow their paragraphs.

![The full report](docs/report.png)

### Keep and find

- **Saved** holds articles, videos, posts and papers, with highlights and notes. Add a link, or use the browser extension.
- **Research** asks Claude a question, shows where sources agree and disagree, and lets you keep the useful ones in Saved.
- **Search** (⌘K) covers your pieces, your library, and the web.
- **Organize** with folders, labels, progress, and grid or list views.

| | |
| --- | --- |
| ![Home](docs/home.png) | ![Saved library](docs/saved.png) |
| ![Research](docs/research.png) | |

Everything except reviews, research and web sources works with no AI at all.

## The demo

The first time you open Stet, it asks whether to look around a demo or start using it. The demo is a full studio of made-up pieces, saved items and finished reviews. It's the same in the web version and the installed app.

- **It saves nothing.** It lives only in that window's memory and never reaches your database. Reload, and it's gone.
- **Once you start, you won't see it again,** on any device. Starting is recorded with your writing. If you wrote something of your own in the demo, you can bring it with you.
- **On the web, it's behind your sign-in,** and Claude doesn't run in it. In the installed app it can, on your plan.

If you added samples with an earlier version, starting takes them out. Any you changed go to the Trash.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open <http://127.0.0.1:3400>. The first screen asks whether to [look around a demo](#the-demo) or start.

With no sign-in set up, the app opens without a password and only answers to this computer. Your data is in `data/stet.db`.

To run real reviews locally, you only need [the bridge](#1-the-bridge-your-claude-plan-automatically).

## Put it on Vercel

This takes about ten minutes. You need a GitHub account and a [Vercel](https://vercel.com) account.

**1. Make your sign-in.** In this folder, run:

```bash
npm run setup
```

Choose a password of at least 12 characters. It writes two values to `.env.local`: `AUTH_PASSWORD_HASH` (a scrambled form of your password that can't be turned back) and `AUTH_SECRET`. That file never goes to GitHub. From now on your local copy asks for the password too.

**2. Have it on GitHub.** Vercel deploys from a repository. To run your own copy, push it to a **private** repository (the license doesn't allow republishing it). With the [GitHub CLI](https://cli.github.com):

```bash
gh repo create stet --private --source . --remote mine --push
```

**3. Import it.** Go to [vercel.com/new](https://vercel.com/new) and choose the repository. Vercel recognizes Next.js, so leave the build settings alone. Open **Environment Variables** and add these two. On a Mac, this copies both, and you can paste them into the first **Key** box together:

```bash
grep '^AUTH_' .env.local | pbcopy
```


| Name | Value |
| --- | --- |
| `AUTH_PASSWORD_HASH` | starts with `scrypt:` |
| `AUTH_SECRET` | a long random string |

Then choose **Deploy**.

**4. Add a database.** Install [Turso from the Vercel Marketplace](https://vercel.com/marketplace/tursocloud) (there's a free tier) and create a database. If you already have one, open your project's **Storage** tab and connect it there. Connect it for **Production**. Either way it adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` for you. Stet makes its own tables the first time it opens.

**5. Redeploy.** In **Deployments**, open the menu on the latest one and choose **Redeploy**, so it picks up the database.

Open your project's address and sign in. If anything is missing, you'll see a page that names it. Once you're in, you can [look around a demo](#the-demo) or start.

**6. Install it as an app (optional).** On your deployed address, in Chrome choose **⋮ > Cast, Save and Share > Install page as app**. In Safari, **File > Add to Dock**. On a phone, **Share > Add to Home Screen**. It opens in its own window and is the same Stet.

After that, every push to `main` updates your copy.

The copy on your computer has its own database, and the two don't sync. To have both use the hosted one, copy the two Turso values into `.env.local`.

## Connect Claude

There are three ways. Stet uses the best one available at the time, in this order, and *Settings > Connections* says which.

| | The bridge | API key | Claude app connector |
| --- | --- | --- | --- |
| **How reviews start** | Press Review in Stet | Press Review in Stet | Press Review in Stet, then tell Claude "Do my waiting Stet requests." |
| **Where Claude runs** | Claude Code on your computer | Claude API | The Claude app |
| **Paid by** | Your Claude plan, within its limits | Claude Console, per use, separate from a plan | Your Claude plan, within its limits |
| **Needs** | Your computer on, with the bridge running | `ANTHROPIC_API_KEY` in Vercel | A deployed copy, and Claude open |
| **Also lets you** | | Review when your computer is off | Talk to Claude about your pieces and library |

If you have a Pro or Max plan, start with the bridge. It's the closest to "behind the scenes."

A hosted app can't sign in to your Claude plan directly. Plans are for using Claude yourself, through Claude's own apps and Claude Code. The bridge and connector work within that: Claude Code or the Claude app does the thinking, signed in as you, and Stet only hands over the request and takes back the answer.

### 1. The bridge: your Claude plan, automatically

The bridge is a small program on your computer. It asks your copy of Stet for waiting requests, has Claude Code do each one, and sends the answer back.

1. Install [Claude Code](https://code.claude.com/docs) and sign in with your Claude account by running `claude` once.
2. In Stet, go to **Settings > Connections** and choose **Make a bridge token**.
3. In a terminal, in this folder, run this and paste what Stet showed you when it asks:

```bash
npm run bridge:setup
```

It saves both values in `.env.local`, making that file if needed, and starts. Leave it running while you write. After that, `npm run bridge` is enough. Run the setup again if you move to a different address, such as from your computer to Vercel.

Now press **Review** in Stet. In testing, a copy edit of a short piece took 16 seconds and a research question took under two minutes. Long pieces take longer.

<details>
<summary>Start the bridge automatically on a Mac</summary>

Save this as `~/Library/LaunchAgents/stet.bridge.plist`, replacing both `/path/to/…` values. `which node` and `which claude` show the folders that belong in `PATH`.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>stet.bridge</string>
  <key>WorkingDirectory</key><string>/path/to/stet</string>
  <key>ProgramArguments</key>
  <array><string>/path/to/node</string><string>bridge/bridge.mjs</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>/tmp/stet-bridge.log</string>
  <key>StandardOutPath</key><string>/tmp/stet-bridge.log</string>
</dict>
</plist>
```

```bash
launchctl load ~/Library/LaunchAgents/stet.bridge.plist
```

</details>

What the bridge won't do: Claude runs in an empty folder with no access to your files or commands. Reviews get no tools at all. Research and source requests can search and read the web. Your Claude Code settings, hooks and connectors are left out, and any `ANTHROPIC_API_KEY` on your computer is hidden from it so it can't bill a key by surprise.

### 2. The Claude app: a connector

This puts Stet inside Claude on the web, desktop and phone. It needs a deployed copy, because Claude connects from its own servers.

1. In Claude, go to **Customize > Connectors**, choose **+ Add**, then **Add custom connector**.
2. Name it Stet, and paste your address with `/api/mcp` on the end:

   ```text
   https://your-project.vercel.app/api/mcp
   ```

   Use your main production address. Vercel's preview addresses sit behind Vercel's own sign-in.
3. If it asks about the OAuth client, choose **Register automatically**.
4. Choose **Add** and connect. Claude sends you to Stet to sign in and approve it.

Custom connectors work on Free, Pro, Max, Ultra, Team and Enterprise plans. Free allows one.

In a chat, turn Stet on from the **+** menu under **Connectors**. Then try:

- "Do my waiting Stet requests."
- "Start an Argument review of my latest piece in Stet."
- "What have I saved about act breaks? Quote the highlights."
- "Start a draft in Stet from these notes."

Claude can list, read and search your pieces and library, start drafts, save items, and do reviews. It has no way to change or delete a piece, accept a suggestion, or publish. You disconnect it in *Settings > Connections*, and that takes effect at once.

**Claude Code** can use the same connector with a token. *Settings > Connections > Make a token for Claude Code* shows the command. This also works with a local copy.

### 3. An API key

1. Make a key in the [Claude Console](https://console.anthropic.com) and add credit. This is separate from a Claude plan.
2. In Vercel, add `ANTHROPIC_API_KEY` to the project and redeploy. Never put it in the code.

Reviews then run on Vercel. `STET_MODEL` changes the model (`claude-opus-5-5` unless you set it). You can keep the bridge too: Stet uses it while it's running and the key when it isn't.

## Add the browser extension

For Chrome. Edge, Brave and Arc use the same kind of extension.

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and pick the `extension` folder.
3. In Stet, go to **Settings > Connections** and choose **Make an extension token**.
4. Open the extension's options, paste your address and the token, and allow it to reach that address.

Select a passage and press **Alt+Shift+S** (or right-click, or click the icon) to save the page with that passage as a highlight. Saving a page again adds the new highlight to it. The extension reads a page only when you ask it to, and its token can only add to your library.

## The installed Claude app

There's a second way to run Stet, with no website and no setup: as an app installed from Claude. It's the same editor, reviews and library, built as one page that runs in its own window.

| | Installed Claude app | Web version |
| --- | --- | --- |
| **Claude** | Built in, on your plan | Bridge, API key or connector |
| **Storage** | Claude's private storage for the app | Your Turso database, or a local file |
| **Web research** | Through Claude Code on your Mac, after you allow "full access" | Through whichever connection you use |
| **Browser extension** | No | Yes |

```bash
npm run build:app
```

This writes `native/dist/stet.html`. Publish it as a Claude artifact with the `db` (root rule: read and write `owner`), `user`, `sample`, `assets`, `downloads` and `desktop` capabilities, then choose **Install as app** in the Claude desktop app.

Anyone else the app is shared with sees [the demo](#the-demo) and never your writing.

The code is in `native/`. `native/claude-store.ts` is the only part that knows about Claude's storage. The studio behind it, in `lib/local/`, is the one the demo runs on too.

## Where your writing lives

On Vercel, in your Turso database. Locally, in `data/stet.db`. Nothing goes anywhere else except the text of a request when you ask Claude for one.

- **Take it with you.** Settings > Saving and backup > *Download everything*. The zip has Markdown, pictures, and a plain-text list of your library. Do this now and then.
- **Two windows.** If a piece changes in another window or on another device, Stet asks which to keep. The other becomes a version.
- **Offline.** If the connection drops, changes wait in your browser and are sent when it's back.
- **Deleting.** Pieces go to the Trash first.

## How it works

```
browser ──── Next.js app ──── SQLite (Turso, or a local file)
                 │
                 │  a queue of requests
                 ├──── bridge ───── Claude Code on your computer
                 ├──── API key ──── Claude API
                 └──── /api/mcp ─── Claude app
```

A review is a request in a queue. Whoever picks it up gets the instructions, the piece as numbered paragraphs, and the exact form the answer must take. The answer goes through one set of checks no matter where it came from.

| Folder | What's in it |
| --- | --- |
| `app/` | Pages and routes |
| `components/` | The interface: `write/` (editor, outline), `review/` (cards, report), and the rest |
| `lib/doc/` | The document: export, finding quotations, applying a change, following paragraphs through edits |
| `lib/claude/` | Instructions, the form answers take, and the checks on them |
| `lib/server/` | Database, sign-in, queue, connector |
| `lib/local/` | A studio that runs in the window: the demo, and what the installed app is built on |
| `bridge/` | The program that runs Claude Code |
| `native/` | The installed Claude app |
| `extension/` | The browser extension |

Built with Next.js, React, Tiptap, libSQL, and the Anthropic and MCP SDKs.

### Security

- One owner, one password, stored only as a scrypt hash. Eight wrong tries from an address lock it out for a while. Changing the password signs out every device.
- A deployed copy stays closed until sign-in and a database are set up.
- Every token does one job (extension, bridge or connector), is stored only as a hash, and can be disconnected.
- The connector signs in with OAuth and PKCE, and sends people back only to Claude or your own computer.
- Links you save are fetched from public addresses only, and stored as text.
- Text from saved pages is marked as material to read, never as instructions, when it goes to Claude. Reviews have no tools to misuse in any case.

### Working on it

```bash
npm run typecheck && npm run lint && npm test
```

```bash
npm run build && npm run test:server
```

`test:server` starts the built app with a made-up password and an empty database, and checks sign-in, saving, tokens, the connector and its OAuth sign-in from the outside. CI runs all of it on every push.

`npm install` turns on a check that stops secrets from being committed by accident.

## Settings reference

| Variable | Where | What it does |
| --- | --- | --- |
| `AUTH_PASSWORD_HASH`, `AUTH_SECRET` | Vercel | Sign-in. Made by `npm run setup`. |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Vercel | Added by the Turso integration. Other prefixes are found automatically. |
| `ANTHROPIC_API_KEY` | Vercel, optional | Runs reviews with the Claude API. |
| `STET_MODEL` | Vercel, optional | Model for the API key. |
| `STET_URL`, `STET_TOKEN` | Your computer | For the bridge. |
| `STET_BRIDGE_MODEL`, `STET_CLAUDE_PATH` | Your computer, optional | Model for the bridge, and where `claude` is if it isn't found. |
| `STET_DATA_DIR` | Your computer, optional | Keeps the local database somewhere else. |
| `STET_OAUTH_REDIRECT_HOSTS` | Vercel, optional | Lets another MCP client connect. Comma-separated host names. |

## If something goes wrong

| You see | Try |
| --- | --- |
| "Stet isn't set up yet" | The page names what's missing. Add it in Vercel, then redeploy. |
| "AUTH_PASSWORD_HASH isn't a password hash" | You pasted your password. Paste the value from `.env.local`, which starts with `scrypt:`. |
| A review says it's waiting for Claude | The bridge isn't running. Start it, or tell Claude "Do my waiting Stet requests." |
| The bridge says the token wasn't accepted | Make a new one in Settings > Connections, then run `npm run bridge:setup`. |
| You can't find `.env.local` | It's made by `npm run setup` or `npm run bridge:setup`. Finder hides names that start with a dot: press ⌘⇧. to show them. |
| The bridge says Claude Code isn't installed | Set `STET_CLAUDE_PATH` to what `which claude` prints. |
| The bridge reports missing authentication | Run `claude` and sign in. |
| Claude can't connect to Stet | Use the production address, ending in `/api/mcp`, and check that it opens in a private window. |
| "Suggestions didn't match your text and were left out" | Normal. Stet refused changes it couldn't place exactly. |
| You forgot your password | Run `npm run setup` again and replace `AUTH_PASSWORD_HASH` in Vercel. |

## Known limits

- It's for one person. There are no accounts, sharing or comments.
- The API-key path, a live Vercel deployment, and the connector inside the real Claude app haven't been tried yet. The connector is tested with the MCP SDK, including its sign-in.
- The route the extension saves to is tested. The extension itself hasn't been run in a browser yet.
- It doesn't fetch video transcripts. Saved videos keep their title, notes and highlights.
- Pages behind a paywall or built entirely in the browser save best through the extension.
- Pictures are kept in the database, up to 4 MB each after shrinking. Exported HTML names them instead of linking to them, so upload them wherever you publish.
- The bridge relies on Claude Code's `claude -p`. If a future version changes how it signs in, the bridge may need an update.

## License

[PolyForm Strict 1.0.0](LICENSE.md). You're welcome to download it and run it for yourself, for personal, non-commercial use. You may not change it, build on it, redistribute it, or use it commercially. For anything else, ask first.
