---
paths:
  - "server/preview.ts"
  - "web/framehost.ts"
  - "server/preview.test.ts"
---

File previews (`server/preview.ts`): `ui` open_artifact `path` (or a `file://` url) shows an agent's file or folder (HTML, SVG, PDF, images, Markdown, text, a folder's index.html or a list) without a server or port (a relative path is from the task's folder, `~/…` from the task owner's home): a token per task and folder in `<data>/previews.json`, the address `/preview/<token>/<file>` on Taskdesk's own origin (relative, so every client reaches it at its own address). The token is the key; refused: `..`, hidden files, secret-looking names, links out of the folder, a home or / as a whole, and in multiplayer every file the task's owner does not own. HTML and SVG run in `Content-Security-Policy: sandbox` without allow-same-origin (an opaque origin: no API, cookies or storage of Taskdesk); the first script of each page (`shimOf`) gives it storage in memory, tells the pane its title and address and runs the picker (`pickInPage`) on request. Markdown and text become pages here. The pane shows these in an `<iframe>` in every client (`web/framehost.ts`: the talk with the shim, and the screenshot cut from the desktop app's window picture; a browser picks without one). A task on another computer: one file is copied here first. Tests `server/preview.test.ts`.
