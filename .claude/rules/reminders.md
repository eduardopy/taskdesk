---
paths:
  - "web/when.ts"
  - "server/remind.test.ts"
  - "server/asking.test.ts"
---

Reminders from cards: the cards have no reminder row of their own (removed; H or the menu sets a reminder). The agent can add its own reminder: a `kind: "remind"` next step (report_done) or option (ask_user) with `at` (`remindAtOf` in `web/when.ts`, shared with the server) and an optional `reply`. `POST /api/tasks/:id/remind` takes `until`, or `step` / `askId`+`option` (`resolveRemind` in `routes/tasks.ts`). Time zone (#949): The web reads words such as `tomorrow 9:00` and whole-day or whole-week card offsets such as `+1d` and `+1w` in the browser's zone. These offsets mean 09:00 on the target local calendar day. The app sends the deadline as `until` with `step` or `askId` and `option`. The server keeps that calendar deadline and uses its own zone for clients that omit it. It resolves elapsed card offsets (`+2h`, `+1.5d`) from the click and reads ISO timestamps directly. The web also sends `tz`, so the activity row names the time in that zone (`remindLabel`); the reply waits in `task.remindThen` and `fireReminders` (runner.ts) sends it to the agent when it is due, else the task only comes back. A card that opens, a result or an error that comes while a task waits in Later ends the reminder and brings it back to Needs you (`syncAsking` and `updateTask` in `store.ts`; one already there when it was put away keeps it in Later). Tests `server/remind.test.ts`, `server/asking.test.ts`.
