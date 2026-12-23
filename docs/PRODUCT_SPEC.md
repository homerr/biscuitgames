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
- Family-friendly, original content.

## 2. Scope

**In scope**

- Single-phone game loop: setup, countdown, timed round, results.
- Tilt controls with tap-zone fallback.
- Built-in decks served by `/api/decks`, plus browser-local custom decks.
- Per-device best scores in localStorage.
- Deployment behind HTTPS (Docker + Cloudflare Tunnel); see `docs/DEPLOYMENT.md`.

**Out of scope unless explicitly requested**

- Rooms, multiplayer sync, WebSockets, accounts, auth, or server sessions.
- Server-side persistence, databases, or a server-side deck editor.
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

### Countdown

- 3 → 2 → 1 → Go! at 700 ms per step (Go! half a step).
- Motion permission and fullscreen requests happen from the Start button gesture,
  before any other await. Fullscreen and wake lock are best-effort.
- Tilt samples collected during the countdown establish the neutral "on forehead"
  angle. If no samples arrive before play begins, the first in-play sample becomes the
  baseline.

### Round

- Words are drawn from a shuffled deck without repeats until exhausted, then reshuffled
  without immediately repeating the last word.
- Correct increments the score; skip does not. Each word appears in the results review
  in reverse chronological order with its outcome.
- Timer uses an absolute `performance.now()` deadline so backgrounding does not pause
  it. Show urgency in the last 10 seconds.
- Tilt uses `DeviceMotionEvent.accelerationIncludingGravity.z` (screen-normal gravity)
  relative to the calibrated baseline: delta beyond 25° triggers, returning within 10°
  re-arms, with a 650 ms cooldown. Negative delta (screen normal dipping down) means
  correct unless swapped.
- Tap fallback: left half = correct, right half = skip, 180 ms debounce. Always active.

### Results

- Show score, answer review, new-best notice, "Play again" and "Change deck".
- Update best score for the current deck + duration in localStorage.

### Persistence

All browser-side, keys prefixed `onmyhead.`:

- `onmyhead.customDecks` — JSON array of `{ id, name, words }`
- `onmyhead.bestScores` — map of `<deckId>:<duration>` to best score
- `onmyhead.swapTilt` — `"0"` or `"1"`

## 4. Built-in deck library

### Target library

Expand from the current 4 starter decks to **10 decks of 40–50 words each** (~420–500
words total). Existing decks currently have 30 words and should be topped up to the
target. All decks are family-friendly.

| id | name | status | target |
| --- | --- | --- | --- |
| `animals` | Animals | starter (30 words) | expand to 40–50 |
| `food-drink` | Food & Drink | starter (30 words) | expand to 40–50 |
| `actions` | Everyday Actions | starter (30 words) | expand to 40–50 |
| `places` | Places | starter (30 words) | expand to 40–50 |
| `sports-hobbies` | Sports & Hobbies | new | 40–50 |
| `music` | Music & Instruments | new | 40–50 |
| `jobs` | Jobs & Roles | new | 40–50 |
| `nature` | Nature & Outdoors | new | 40–50 |
| `household` | Household Objects | new | 40–50 |
| `fairy-tales` | Fairy Tales & Characters | new | 40–50 |

### Data format

All built-in decks live in a single JSON array in `data/decks.json`:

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
- `name`: Title Case, unique, shown in the deck picker.
- `words`: array of non-empty strings, Title Case, one word or phrase per entry.
- Use 2-space indentation and UTF-8, matching the existing file.

### Content rules

- **Original content only.** Do not copy word lists from Heads Up!, Bunnyhops, or any
  other game, app, or website. Generate fresh lists.
- **Family-friendly:** no profanity, sexual content, drugs/alcohol/drinking-game cues,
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
- **Length:** 40–50 words per deck once expanded. The automated test enforces a floor of
  20 words per deck so content can be added incrementally without breaking the build.

### How an agent populates the content

1. Read this section and the current `data/decks.json`.
2. For each existing deck, add original words until it has 40–50 entries; keep every
   existing valid word unless replacing a mistake.
3. Add the six new decks from the target table with 40–50 words each, using the exact
   ids/names given. Keep the array ordered as in the table: starters first, then new
   decks.
4. Check the rules above: family-friendly, original, no duplicates anywhere in the
   library, spelling and formatting consistent.
5. Validate with:
   ```sh
   cargo test
   cargo fmt --check
   cargo clippy --all-targets -- -D warnings
   ```
   The unit test in `src/decks.rs` checks unique ids, non-empty unique words across the
   whole library, non-empty names, and the 20-word floor.
6. Spot-check the API with `cargo run` and `curl -s http://localhost:3000/api/decks`
   (or the integration test in `tests/http.rs`).
7. Content-only work should not change the frontend, server routes, or dependencies.
   Update the status column in the table above if adding decks changes it.
8. Commit example (Conventional Commits):
   `feat(decks): expand built-in deck library to ten categories`

## 5. Quality bar

- `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test` passes.
- `node --check web/app.js` passes after JS changes.
- The app remains a single self-contained server binary; `docker build` succeeds and
  serves `/api/health`.
- No new runtime dependencies without a clear need; browser-side state only unless the
  scope changes explicitly.
- All built-in content is original and licensed with the project (AGPL-3.0-or-later).
