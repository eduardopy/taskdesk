# Security model

What Taskdesk protects, what it does not, and what leaves your machine. To report a problem, see [SECURITY.md](../SECURITY.md).

## The one rule first: agents can do what you can do

Agents run Claude Code (or Codex) in **bypass-permissions mode**. An agent reads and changes files and runs commands as the Unix user it runs as, without asking. Taskdesk does not sandbox normal tasks. Give Taskdesk only a machine, accounts and keys that you trust an agent with. A prompt injection (a web page, an email, a file that tells the agent to do something) can make an agent act against you; Taskdesk limits where secrets go, but it cannot stop an agent from misusing what it can reach.

Everything below is the boundary around the agents: who can reach Taskdesk, and which secrets an agent can and cannot see.

## Three ways to run it

| Setup | Who the agents run as | Who can reach the UI and API |
| --- | --- | --- |
| **Single-user Mac** (path A) | your own macOS user | only this Mac: `127.0.0.1:5270`, `Host` check and an `x-taskdesk` header, so web pages cannot call it |
| **Single-user server** (path B, one person) | the service's Unix user `taskdesk`; all agents share it, its files and its keys | only your tailnet, through `tailscale serve` on a unix socket (or the Taskdesk network, same rule) |
| **Multiplayer server** (`people.json`) | one Linux user per person (`td-<person>`), started through the root wrapper `taskdesk-as`; a person's agents cannot read another person's home | only the tailnet or the Taskdesk network; each request acts as the login that `tailscale serve` names |

More about each:

- **Tailscale only.** The web UI and the API are only on the private network, never on a public address (the public ports, 22, 443, 3478/udp and 41642/udp, belong to the network itself, or to SSH). They go through `tailscale serve`; a request that starts on the server itself (no forwarded Tailscale login, or one of the server's own addresses) acts as nobody and gets 403, so a local process cannot act as a person. Agents reach Taskdesk only through their own task's MCP endpoint on `127.0.0.1` with a token per task. Do not use Tailscale Funnel for Taskdesk.
- **The Taskdesk network** ([mesh.md](mesh.md), optional) replaces the Tailscale account with the server's own Headscale. Then the server does listen publicly, but only Headscale (control and relay, 443/tcp, 3478/udp) and the sign-in address (8444/tcp, the same certificate): it takes only a provider's answer to a sign-in Taskdesk started in the last 15 minutes (matched by its state, single use, the kit checks PKCE again), a Google sign-in page with its 15-minute ticket and OpenRouter's answer, each only in the browser that opened the sign-in's single-use start link (an HttpOnly cookie), so a forwarded provider link cannot put someone else's account into your connector; everything else is 404 and no identity header counts there. The web UI and the API stay behind the network's node and its `tailscale serve`, with the same identity rule. People's devices reach only the server, never each other; a join code is one device for 30 minutes, made only by the person's own click or by root.
- **Published pages** (optional, on a server with the Taskdesk network): a page an agent showed with `widget` can be made public by the person's own click (Publish in its full screen; agents cannot publish). Anyone with its link opens it in any browser. They are served by their own unit, `taskdesk-pages.service` (`server/pagesd.ts`, set up by `scripts/server/pages.sh`), on the server's public address on port 8443 with the network's certificate. It serves only `/p/<key>/` and `/p/<key>/v<n>` (the key is 128 random bits), sees only the published folder (the rest of `/srv/taskdesk` and `/home` are hidden from it), gets no secrets, and sends each page with a sandbox CSP without `allow-same-origin`, no referrer and noindex. Unpublish (or deleting the task) deletes every version. The web UI and the API stay behind the network as before.
- **Incognito tasks** (multiplayer server) run in a box of their own: an empty home, their own uid, no `/home`, `/opt`, `/var`, `/run`, `/usr/local`, no localhost and no tailnet, no connectors, no Taskdesk tools, no memory or CLAUDE.md. Deleting the task deletes the box.
- **The iPhone listener** binds to the Tailscale address only, needs a bearer token and allows a fixed list of calls (no terminals, commands, accounts or settings).
- **A single-user server is not a multi-user boundary.** All agents there share one Unix user. Use the multiplayer setup when more than one person uses the server.

## Keys and tokens

- On a Mac, keys stay in the macOS Keychain; on a server in `/etc/taskdesk/env` (root only) or the per-person token store (readable by the service only). Taskdesk stores only their names and never puts a key into a session's environment, a task event or an API response.
- Provider keys reach Claude Code through an `apiKeyHelper`, not through the environment.
- Connector keys and logins (on a server) live in the person's connector gateway (`taskdesk-gateway@<user>`), which runs the connectors; sessions talk to the gateway, not to the keys.

## The Mac guard

When a server can run commands on your Mac (`run_on_mac`, Mac as a place), the Mac guard makes the Mac refuse every job of the server unless you approved it: with Face ID on your paired iPhone (a grant signed by the iPhone's Secure Enclave key) or with Touch ID on the Mac. Grants are limited in time (at most 24 h) and checked by the Mac with its own clock. Turning the guard off, ending a grant and unpairing are signed too, so a taken-over server cannot create, extend or switch off the guard. Details: [.claude/rules/mac-guard.md](../.claude/rules/mac-guard.md).

## Website logins and payment cards

Taskdesk's own vaults ([passwords.md](passwords.md)) are the default; 1Password, Bitwarden (or Vaultwarden) and KeePassXC work the same way ([logins.md](logins.md)). Agents never see passwords, one-time codes or card numbers. Taskdesk types them into the page itself (`login_fill`, `login_otp`, `card_fill`), only on the item's own site, and checks the page's address again just before it types.

- **Free vaults:** a vault key (for 1Password a service-account token) that only the service can read. Fills from these vaults need no approval.
- **On-request vaults:** the token is sealed to the Secure Enclave key of your iPhone (or your Mac). The server cannot open it. Each use needs your Face ID or Touch ID for that task and site; the opened items stay in memory only, for at most 2 hours.
- **Cards:** always on request, one approval for one fill.
- **SMS codes:** forwarded from your iPhone only after a Face ID approval, kept 5 minutes, filled once.

The full threat model is in [logins.md](logins.md).

## Connectors that ask you

Every connector has a level, as passwords do: Fills at once, Asks you, Never for agents ([kit/docs/connectors.md](../kit/docs/connectors.md) "Levels"). "Never for agents" takes it from every session and the gateway refuses its calls; only the person sets a level, never an agent.

A Google or Microsoft connector at "Asks you" keeps its sign-in only in your phone's keychain (iPhone Keychain, Android Keystore). Every task that wants to use it needs your Face ID or fingerprint approval (read only, or with writing). The approval mints a short-lived access token that stays in the service's memory and is gone at the end of the approval or on a restart. Every call is logged on the phone.

## Sensitive sites

The server browser forgets its cookies and storage for production dashboards (Cloudflare, Stripe, cloud providers, Tailscale, admin consoles; the list is in `<data>/browser/sensitive-sites.json`) at the end of each agent turn and after 30 minutes without a tab on the site. A sign-in there never outlives the task that needed it.

## What leaves the machine

Taskdesk itself sends **no telemetry** and no analytics. The desktop app does not start Electron's crash reporter; nothing is uploaded when it crashes. On Windows and Linux it updates itself from GitHub Releases (on a Mac the update job does it). Taskdesk connects to: 

| To | When |
| --- | --- |
| Your model provider: Anthropic (Claude), OpenAI (Codex), OpenRouter, or the endpoint you added | every agent turn and every orchestrator decision. Ollama and LM Studio stay on your machine. |
| GitHub (or wherever your clone points) | the update job: `git fetch` every 5 minutes on a Mac, on each `update-server.sh` on a server |
| Tailscale | the server, the iPhone app and the Mac channel use your tailnet; Tailscale's coordination server sees the devices, not the traffic. Not with the Taskdesk network ([mesh.md](mesh.md)): its coordination and relay run on your server |
| Let's Encrypt, sslip.io (nip.io after Let's Encrypt's limit per name) | only with the Taskdesk network: the certificate for its public name, and (without a name of your own) the DNS name of the server's address |
| 1Password, Bitwarden, KeePassXC | only when you connect one for website logins: the `op` CLI, the 1Password SDK, `bw` or `keepassxc-cli` reads the vaults you chose. Taskdesk's own vaults call nobody. |
| Apple Push Notification service | only with a paired iPhone and your own APNs key: a push when a task needs you (the task title and up to 240 characters of the question or summary, through Apple). Without your own key the public app goes through the Taskdesk push relay instead: end-to-end sealed, it sees only "A task needs you" and a blob (`TASKDESK_PUSH_RELAY=off` turns it off; [push-relay/README.md](../push-relay/README.md)). The Android app uses Firebase the same way. |
| The browser's push service (Google for Chrome and Edge on Android, Mozilla, Apple, Microsoft) | only when you allow notifications in a browser (Web Push, `server/webpush.ts`): a push when a task needs you, end-to-end encrypted to that browser (RFC 8291), so the push service sees only a blob, its size and the time. The server sends only to the known push services' hosts. Settings › Notifications › With no tab open › Turn off ends it for that browser |
| The Taskdesk team's bug-report endpoint | only when you press Send on a bug report (never an agent, never by itself); the report is masked first, and you can see it before it leaves (`TASKDESK_REPORT_URL=off` keeps reports on this machine; [bug-reports.md](bug-reports.md)) |
| GitHub's public API | the version check: how far the running code is behind the newest release (at most twice an hour; `TASKDESK_VERSION_CHECK=off`). Also the star prompt: only when you click Star, with your own `gh` login |
| OpenRouter, Anthropic, OpenAI, Google (public pages and lists) | price lists for the Usage page: OpenRouter's public model list and the vendors' public pricing pages, every 12 hours (`TASKDESK_PRICES=off`). No account data is sent |
| OpenRouter, OpenAI | voice messages: the audio goes to the transcription models with the person's own OpenRouter key (Voxtral) and an OpenAI key; turn voice input off in Settings › Behavior |
| Google, Microsoft | only for connectors that ask you: the token exchange at sign-in and approval |
| WhatsApp | only when you link a WhatsApp number (the WhatsApp chat). It uses the unofficial Baileys library, which WhatsApp does not allow: a linked number can be banned. Use a number you can lose. |
| Hugging Face, npm, Homebrew, apt | at install time: the dictation models, packages |

The agents themselves reach whatever their task needs: the connectors you set up, websites, package registries, your servers. Claude Code and Codex may send their own usage and error reports to their vendors under their own settings; see their documentation (for Claude Code, `DISABLE_TELEMETRY=1` or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` in your environment turns them off). Sessions on other providers already run with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`.
