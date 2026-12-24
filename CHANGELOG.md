# Changelog

Newest first. The top entry must match the version in `Cargo.toml` (a test checks this).
See `docs/PRODUCT_SPEC.md` §5 for when to bump which number.

## 0.2.0 (2026-12-24)

- The round timer is a ring that drains as time runs out, and beats red for the last 10
  seconds.
- Press and hold the timer to end a round and return to the menu.
- Correct and Skip are now clear buttons in a bar along the bottom. Tapping elsewhere on
  the screen no longer answers.
- The menu shows the app version.

## 0.1.0

- First playable version: tilt controls, 12 built-in decks, custom decks and best scores.
