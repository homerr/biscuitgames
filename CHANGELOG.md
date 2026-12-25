# Changelog

Newest first. The top entry must match the version in `Cargo.toml` (a test checks this).
See `docs/PRODUCT_SPEC.md` §5 for when to bump which number.

## 0.7.0 (2026-12-25)

- A "← Biscuit Games" button at the top of the setup screen takes you back to the
  Biscuit Games site.
- The source code is now on GitHub, linked from the Biscuit Games site, the terms, the
  game's footer and the README.
- The README now introduces Biscuit Games, with On My Head's guide in its own page.

## 0.6.1 (2026-12-25)

- The privacy and terms pages now cover all of Biscuit Games and live at
  biscuitgames.uk/privacy and /terms. General terms come first, with On My Head's own
  section after them. The old addresses under /onmyhead/ redirect.
- A note that the source code is coming soon.

## 0.6.0 (2026-12-25)

- The game can now live in a folder of a bigger site, ready for its new home at
  biscuitgames.uk/onmyhead/. Offline play and the home screen app work there too.
- A landing page for Biscuit Games.
- The privacy page covers the Biscuit Games site as well.
- For self-hosters: the decks are now at `/decks.json` instead of `/api/decks`, and the game
  can be published as plain files on Cloudflare Pages.

## 0.5.0 (2026-12-24)

- An optional "Buy me a beer" link at the bottom of the menu. Tips unlock nothing. The
  privacy and terms pages explain what happens when you use it.

## 0.4.0 (2026-12-24)

- New privacy and terms of use pages, linked from the bottom of the menu. They work offline
  too.
- Whoever hosts the game can show a contact address on those pages by setting
  `CONTACT_EMAIL`.

## 0.3.1 (2026-12-24)

- Tighter security for running on the public internet: every response now tells the browser
  to load nothing but the game's own files and to refuse to show it inside another site.
- Motion sensors are only read during a round, which is kinder to the battery.
- `docker stop` now stops the server straight away, and Docker Compose runs it locked down
  with memory and process limits.
- A smaller, leaner server. It no longer reads `RUST_LOG`.

## 0.3.0 (2026-12-24)

- Add the game to your home screen to play without the browser's bars. iPhone Safari shows
  a tip explaining how.
- New app icon and favicon: a dizzy head with the phone bouncing off it.
- Once opened over HTTPS, the game also works offline.
- Long phrases fit better while the browser's bars are showing, and Correct and Skip are
  slimmer when the phone is sideways.
- The page no longer scrolls or bounces during a round.
- The screen stays awake after switching away mid-round and coming back.

## 0.2.0 (2026-12-24)

- The round timer is a ring that drains as time runs out, and beats red for the last 10
  seconds.
- Press and hold the timer to end a round and return to the menu.
- Correct and Skip are now clear buttons in a bar along the bottom. Tapping elsewhere on
  the screen no longer answers.
- The menu shows the app version.

## 0.1.0

- First playable version: tilt controls, 12 built-in decks, custom decks and best scores.
