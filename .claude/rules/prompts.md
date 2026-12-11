---
paths:
  - "server/prompts.ts"
---

`server/prompts.ts`: all text the agents and the orchestrator read. Change it with care: every session reads it. Chat text is only for the person: `agentAppend` (and `setupAgentPrompt` in `server/setupPrompt.ts`) tells agents never to write internal notes, self-instructions, or tool-call narration (such as Monitor) into chat text (#1334).
