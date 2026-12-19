# VOID game versioning policy

This policy applies to every future change to the VOID game in this repository.

## Frozen baseline
- **VOID 1.0.0 is immutable.** Never edit, overwrite, or repurpose its source snapshot.
- New development always happens in a separate versioned branch and release copy.

## Version sequence
Use three numeric components: `MAJOR.MINOR.PATCH`.

1. Start from `1.0.1`, then advance the final component for every distinct game change: `1.0.2`, `1.0.3` … `1.0.9`.
2. After `1.0.9`, advance the middle component and reset the final component: `1.1.0`.
3. Continue `1.1.1` … `1.1.9`, then `1.2.0`, and repeat.
4. Never reuse a version number. Never replace an earlier version's source or history.

## Branch and release discipline
- Development branch names use `feature/void-X.Y.Z`.
- Every release increment has a corresponding commit/PR and a changelog entry.
- Keep the frozen `1.0.0` baseline independently verifiable.
- A tested branch preview is not a production release. Do not update the Telegram bot, production Worker, or production Pages URL without explicit release approval and successful validation.

## Current development
- Frozen baseline: `1.0.0`
- Previous work increment: `1.0.1`
- Previous increment: `1.0.2`
- Previous increment: `1.0.3`
- Previous increment: `1.0.4`
- Current increment: `1.0.5`
