# Product Specification

## 1. Product summary

**On My Head** is a self-hosted, single-phone web party game in the spirit of Heads
Up! and Bunnyhops.

One player holds their phone flat on their forehead with the screen facing the group.
The group sees a word and gives verbal or acted clues. The holder guesses, then nods
down for correct or up to skip. No installs, accounts, or network play are required.

Design goals:

- Playable immediately in any mobile browser; works on desktop with tap controls for
  testing.
- One Rust binary, embedded frontend and built-in decks; no external services.
- Simple, readable code with browser-side state only.
- Original content, family-friendly except the clearly labelled Rudeboi (18+) deck.

## 2. Scope

**In scope**

- Single-phone game loop: setup, countdown, timed round, results.
- Tilt controls with on-screen button fallback.
- Built-in decks served as `decks.json`, plus browser-local custom decks.
- Per-device best scores in localStorage.
- Deployment behind HTTPS (Cloudflare Pages, or Docker + Cloudflare Tunnel); see `docs/DEPLOYMENT.md`.

**Out of scope unless explicitly requested**

- Rooms, multiplayer sync, WebSockets, accounts, auth, or server sessions.
- Server-side persistence, databases, or a server-side deck editor.
- Sending any player input to the server. It answers only `GET`/`HEAD` for its own files.
- Native apps, ads, analytics, or third-party network calls.
- Motion controls over plain HTTP (browsers block sensors outside secure contexts).
- Non-English decks or content localisation.

## 3. Gameplay contract

### Setup screen

- Choose a deck (built-in or custom), round length (60, 90, or 120 seconds), and an
  optional "Swap tilt directions" toggle (default: tilt down = correct).
- Show best score for the selected deck + duration, and a short how-to-play guide.
- Allow creating/deleting custom decks. Custom decks are stored in localStorage and
  require a name plus at least one word.
- A "← Biscuit Games" button at the top of the setup screen links to
  `https://biscuitgames.uk/` (absolute, because the game is at `/` on the Rust server).
  It is shown on the setup screen only, never during a round.
- The footer has an optional tip link (a plain link that unlocks nothing; no widgets or
  scripts), links to the site-wide privacy and terms pages (`../privacy`, `../terms`), links
  to the source code on GitHub (`https://github.com/homerr/biscuitgames`), and shows the app
  version (see §5).
- In iPhone Safari only, show a dismissible tip on adding the game to the home screen.
  Hide it in the installed app and for good once dismissed.

### Privacy and terms pages

- `/privacy` and `/terms` are site-wide Biscuit Games pages in `public/`, served by the
  Rust server and by Cloudflare Pages alike. They are static, with no script, and linked from
  the landing page footer and the game's footer.
- `/terms` opens with generic terms for the whole site (about, using the site, tips, liability,
  licence, affiliation, law, changes, contact), then a section per game. `/privacy` has the
  site-wide wording first, then a section per game (what it saves, motion sensors).
- Each page has a "← Back" link at the top (the installed iPhone app has no back button) and a
  link to the other page at the foot.
- Old `/onmyhead/privacy` and `/onmyhead/terms` URLs (with `.html`) are 301 redirects in
  `public/_redirects`.
- They show the `CONTACT_EMAIL` address of whoever hosts the copy, or say that none is set.
- Both describe what the sites and games store and send: update them, and their date, when
  that changes.

### Landing page

- `public/index.html` is the Biscuit Games home page at biscuitgames.uk, with one link per
  game and no script. The game lives at `/onmyhead/`; its service worker and manifest cover
  only that folder, so games cannot interfere with each other's offline copies.
- Do not move the game to another address once live: saved scores and custom decks belong to
  the domain and installed copies point at the old address.

### Home screen app and offline play

- The game can be installed as a standalone web app (`public/onmyhead/manifest.webmanifest`). This is
  optional: everything must keep working in a normal browser tab. On iPhone it is the only
  way to lose the browser's bars, as Safari has no fullscreen for pages there.
- `public/onmyhead/sw.js` saves one complete copy per version. The page and decks come from the network
  first, with the saved copy used when offline, on a 5xx, or after 3 s. Versioned files come
  from the saved copy first. It needs HTTPS or localhost.
- `-dev` builds do not register the service worker; test offline play with
  `cargo run --release`.
- iPhones keep the installed app's storage separate from Safari's, so custom decks and best
  scores do not carry over.

### Countdown

- 3 → 2 → 1 → Go! at 700 ms per step (Go! half a step).
- Motion permission and fullscreen requests happen from the Start button gesture,
  before any other await. Fullscreen and wake lock are best-effort. Never await
  them: some browsers leave the request pending forever, which would block the round.
- The neutral "on forehead" angle is taken only once the phone has been steady (within
  6° for 500 ms) and within 30° of vertical. If that has not happened when play begins,
  the round still starts, but tilting does nothing until the phone settles.

### Round

- The page does not scroll during the countdown or round. Sizes use `dvh`, so the word
  fits the space left by the browser's bars.
- The wake lock is requested again when the player returns to the page mid-round.
- Words are drawn from a shuffled deck without repeats until exhausted, then reshuffled
  without immediately repeating the last word.
- Correct increments the score; skip does not. Each word appears in the results review
  in reverse chronological order with its outcome.
- Timer uses an absolute `performance.now()` deadline so backgrounding does not pause
  it.
- The timer is a ring around the seconds left, draining in proportion to the time. For
  the last 10 seconds it turns red and beats (red only with reduced motion enabled).
- Pressing and holding the timer for 800 ms abandons the round and returns to the setup
  screen, with no results and no best score. The circle fills while held; letting go
  early cancels and the round carries on.
- Tilt uses `DeviceMotionEvent.accelerationIncludingGravity.z` (screen-normal gravity)
  relative to the calibrated baseline: delta beyond 35° for 100 ms triggers, returning
  within 12° re-arms, with a 650 ms cooldown. Negative delta (screen normal dipping
  down) means correct unless swapped.
- Readings are smoothed, and the phone's own movement (`acceleration`) is subtracted
  where available, so bumps do not count as tilts.
- The baseline follows the resting position whenever the phone is steady. After an
  answer it is held until the phone returns to neutral, or for 3 s if it never does.
- Button fallback: a bar along the bottom, split 50/50 with 1px lines above and between.
  Correct (green tint) is on the left, Skip (red tint) on the right. 180 ms debounce.
  Always active; tapping elsewhere does not answer.

### Results

- Show score, answer review, new-best notice, "Play again" and "Change deck".
- Update best score for the current deck + duration in localStorage.

### Persistence

All browser-side, keys prefixed `onmyhead.`:

- `onmyhead.customDecks` — JSON array of `{ id, name, words }`
- `onmyhead.bestScores` — map of `<deckId>:<duration>` to best score
- `onmyhead.swapTilt` — `"0"` or `"1"`
- `onmyhead.hideInstallTip` — `"1"` once the home screen tip is dismissed

## 4. Built-in deck library

### Current library

**12 decks of 100 words each** (1,200 total). The size keeps repeats rare across several
games. All decks are family-friendly except `rudeboi`.

| id | name | words | notes |
| --- | --- | --- | --- |
| `animals` | Animals | 100 |  |
| `food-drink` | Food & Drink | 100 |  |
| `actions` | Everyday Actions | 100 |  |
| `places` | Places | 100 |  |
| `sports-hobbies` | Sports & Hobbies | 100 |  |
| `music` | Music & Instruments | 100 |  |
| `jobs` | Jobs & Roles | 100 |  |
| `nature` | Nature & Outdoors | 100 |  |
| `household` | Household Objects | 100 |  |
| `fairy-tales` | Fairy Tales & Characters | 100 |  |
| `random` | I'm so random | 100 | family-friendly mix of the ten themes above; its words are unique to it |
| `rudeboi` | Rudeboi (18+) | 100 | adults only; see "Rudeboi exception" below |

### Data format

All built-in decks live in a single JSON array in `public/onmyhead/decks.json`:

```json
[
  {
    "id": "animals",
    "name": "Animals",
    "words": ["Elephant", "Penguin", "Octopus"]
  }
]
```

- `id`: lowercase kebab-case, unique, stable (do not rename existing ids).
- `name`: Title Case, unique, shown in the deck picker. (`I'm so random` is a deliberate
  exception.)
- `words`: array of non-empty strings, Title Case, one word or phrase per entry.
- Use 2-space indentation and UTF-8, matching the existing file.

### Content rules

- **Original content only.** Do not copy word lists from Heads Up!, Bunnyhops, or any
  other game, app, or website. Generate fresh lists.
- **Family-friendly** (every deck except `rudeboi`): no profanity, sexual content, drugs/alcohol/drinking-game cues,
  graphic violence, hate, politics, or religion. Keep it playable by children and
  adults together.
- **Charade-friendly:** each entry should be concrete, widely recognisable, and
  describable or actable by a group giving clues. Prefer specific nouns, actions,
  landmarks, occupations, and archetypes over abstract concepts.
- **Avoid guessing shortcuts:** do not include a word that is just the deck name or
  exactly repeats another entry. Avoid homophone/spelling-only puzzles.
- **No brands, trademarks, or real people's names.** Public landmarks (e.g. Eiffel
  Tower), generic roles (Dentist), and generic folk/fairy-tale archetypes (Wizard,
  Dragon) are fine.
- **Formatting:** 1–5 words per entry, Title Case, no trailing punctuation, numbers,
  emoji, or leading/trailing whitespace. Use British/Commonwealth spelling consistently
  (e.g. "tyre", "colour", "doughnut", "petrol station") to match existing words.
- **Difficulty spread:** roughly 40% easy, 40% medium, 20% harder/more niche per deck.
- **No duplicates:** case-insensitive duplicates are forbidden within a deck and
  across the whole library.
- **Length:** about 100 words per deck. The automated test enforces a floor of 90.

### Rudeboi exception

`rudeboi` is for adults. Its tone is **cheeky innuendo**: saucy-postcard and toilet humour,
awkward dating, underwear, comic nudity, and alcohol are allowed. Still not allowed: strong
swearing, explicit sex acts, drugs, slurs or jokes at a group's expense, non-consensual
situations, anything involving minors, real people, or brands. All other rules apply. The
"(18+)" in the name is the only warning; there is no age prompt.

### How to change the content

1. Read this section, the mistakes log, and the current `public/onmyhead/decks.json`.
2. Add or replace original words, keeping each deck at about 100 and keeping the array in
   the order of the table above.
3. Read every new entry against the rules. The test cannot spot brands, real people,
   unsuitable allusions, near-duplicates, or obscure words.
4. Validate with:
   ```sh
   cargo test
   cargo fmt --check
   cargo clippy --all-targets -- -D warnings
   ```
   The unit test in `src/decks.rs` checks unique ids, non-empty names, words unique across
   the whole library, a 90-word floor per deck, the 5-word limit, and basic formatting.
5. Run the app and play a round with any changed deck.
6. Content-only work should not change the frontend, server routes, or dependencies.
   Update the table above if decks change, and log any mistakes in the mistakes log.

## 5. Versioning

[Semantic Versioning](https://semver.org), with `version` in `Cargo.toml` as the only
source. The setup screen shows it as `v0.2.0` in release builds (including Docker) and
`v0.2.0-dev` in debug builds (`cargo run`), so a deployed copy and one in development are
easy to tell apart. It is also in the script and stylesheet URLs, so caches cannot mix
versions.

Every commit that changes what users get bumps the version once:

- **Patch** (0.2.0 → 0.2.1): bug fixes, small visual tweaks, deck word changes.
- **Minor** (0.2.1 → 0.3.0): new or changed features, controls or decks.
- **Major**: 1.0.0 when the owner calls it stable; after that, changes that break saved
  scores or custom decks.

Docs, tests and refactors alone need no bump. To bump: edit `Cargo.toml`, add the matching
entry at the top of `CHANGELOG.md`, and run `cargo test`, which updates `Cargo.lock` and
fails if the two versions differ.

## 6. Quality bar

- `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test` passes.
- `node --check public/onmyhead/app.js` passes after JS changes.
- The version and `CHANGELOG.md` are updated with every user-facing change (§5).
- Every response carries the security headers in `src/lib.rs`. The Content-Security-Policy
  forbids inline script and style and anything from another site.
- The app remains a single self-contained server binary; `docker build` succeeds and
  serves `/api/health`.
- No new runtime dependencies without a clear need; browser-side state only unless the
  scope changes explicitly.
- All built-in content is original and licensed with the project (AGPL-3.0-or-later).
