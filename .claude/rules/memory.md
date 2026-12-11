---
paths:
  - "kit/lib/memstore.mjs"
  - "kit/test/memstore.test.mjs"
  - "server/memory.ts"
  - "server/memory.test.ts"
  - "server/routes/memory.ts"
  - "server/memoryday.ts"
  - "web/Memory.tsx"
  - "server/retro.ts"
  - "kit/lib/memsync.mjs"
---

Memory (docs/memory.md is the spec): one memory per person that every engine shares, a folder of notes in their home (`~/.taskdesk/memory`, the format of Claude Code's own auto memory). `kit/lib/memstore.mjs` the store and its rules (save checks type, sizes, secrets, near duplicates; a name with no Latin letter or digit becomes `note-<sha1 prefix>`; forget to `.trash/` with a tombstone; the import of Claude Code's own memory folders and pointing Claude Code at the store, `adoptClaude`; `taskdesk memory <op> --json`; tests `kit/test/memstore.test.mjs`); `server/memory.ts` the mode (Settings › Memory, ⇧J, `settings.memory`: taskdesk by default, native, off; `TASKDESK_MEMORY`), Claude Code sessions get the store as `autoMemoryDirectory`, Codex, Antigravity and Claude Code on other places get the index each turn (`memoryNote` in `prompts.ts`) and the taskdesk tools `memory_search`, `memory_read`, `memory_save`, `memory_forget` (`tools.ts`); on a shared server every operation runs as the person through the kit (`kitJson`); the import every 6 h (tests `server/memory.test.ts`). `routes/memory.ts` `/api/memory` (also `day`, the person's messages of the day, `memoryday.ts`), `web/Memory.tsx`. The nightly retro's step 5 keeps it right (captures the day's facts, merges, removes stale notes, index under 4 KB; `promptFix` in `retro.ts` gives existing retro jobs the new prompt). `memsync.mjs` syncs the stores of the computer and the server and passes a forget across (tombstones).

See also (notes that name the same files; read them before you change shared rules): `nightly-care-retro`.
