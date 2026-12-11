---
paths:
  - "web/when.ts"
  - "server/remind.test.ts"
  - "server/asking.test.ts"
---

In Remind (H) and agent reminder cards, the day parser passes the whole time phrase to the clock parser. `this evening` defaults to 18:00. In `this evening at 8` and `tomorrow evening at 8`, the bare hour means 20:00. Explicit `8am` and `08:00` both mean 08:00. Times for `this evening` or `tonight` must still be ahead today (`web/when.test.ts`).

Reminders from cards: the cards have no reminder row of their own (removed; H or the menu sets a reminder). The agent can add its own reminder: a `kind: "remind"` next step (report_done) or option (ask_user) with `at` (`remindAtOf` in `web/when.ts`, shared with the server) and an optional `reply`. `POST /api/tasks/:id/remind` takes `until`, or `step` / `askId`+`option` (`resolveRemind` in `routes/tasks.ts`). Time zone (#949): words in `at` ("tomorrow 9:00") are the person's wall-clock time. The web reads them in the browser's zone for the chip, toast and tooltip and sends that `until` along with `step` / `askId`+`option`; `resolveRemind` keeps it for words, re-reads relative and ISO `at` itself (they count from the click), and falls back to the server's zone only when a click sends no `until` (phone apps, `/next`, the API). The web also sends `tz`, so the activity row names the time in that zone (`remindLabel`); the reply waits in `task.remindThen` and `fireReminders` (runner.ts) sends it to the agent when it is due, else the task only comes back. A card that opens, a result or an error that comes while a task waits in Later ends the reminder and brings it back to Needs you (`syncAsking` and `updateTask` in `store.ts`; one already there when it was put away keeps it in Later). Tests `server/remind.test.ts`, `server/asking.test.ts`.
