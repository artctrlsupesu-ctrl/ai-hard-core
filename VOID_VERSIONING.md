# VOID game versioning policy

This policy applies to every game change, feature, function, balance adjustment, and release artifact in the VOID repository.

## Frozen baseline
- **VOID 1.0.0 is immutable.** Never edit, overwrite, or repurpose its source snapshot.
- Every distinct completed change receives its own increment and immutable versioned source/release record.

## Version sequence
Use the format `vMAJOR.MINOR.PATCH`, with the PATCH component always written using three digits.

1. Start with `v1.0.001`; each distinct change increments PATCH by exactly one: `v1.0.002`, `v1.0.003`, …, `v1.0.999`.
2. After `v1.0.999`, increment MINOR and reset PATCH to `001`: `v1.1.001`.
3. Continue `v1.1.002` … `v1.1.999`, then `v1.2.001`, and repeat.
4. Never skip, reuse, or silently renumber a version. Never overwrite an earlier version's source.
5. The three-digit PATCH format is mandatory in source metadata, release files, changelog headings, branch names, and release records.

## Branch and release discipline
- Development branches use `feature/void-X.Y.ZZZ`, for example `feature/void-1.0.006`.
- Each increment gets a commit and changelog entry.
- Keep the frozen `1.0.0` baseline independently verifiable.
- A branch preview is not a production release. Deploy to Telegram only after tests pass and both the Pages frontend and Worker backend deploy successfully.

## Current sequence
- Frozen baseline: `v1.0.000` (historical label `1.0.0`)
- Historical increments: `1.0.1` through `1.0.5` (retained as originally published)
- Current normalized increment: `v1.0.006`
