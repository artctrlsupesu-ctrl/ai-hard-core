# Imperator production deployment retry — 2026-12-19

Worker source branch: `feat/imperator-ai-worker-team`

Source commit: `4f660a25acf6ae8e9c1012e0a7b8d5105f2027da`

This deployment preserves the existing Durable Object class and binding:
- `GameRoom` is exported from the Worker entrypoint.
- `game-room.js` is included in the Worker bundle.
- `GAME_ROOMS` binding and the existing SQLite migration `v1` are restored.

Validation: Wrangler dry-run passed; Worker tests 41/41 passed.
