# On My Head

A self-hosted, web-based party game in the spirit of **Heads Up!** and **Bunnyhops**.

One player holds a phone to their forehead with the screen facing everyone else. The
others see the secret word and give clues; the player holding the phone guesses.
No app installs, no accounts — just a browser.

## Play

1. `cargo run` and open <http://localhost:3000>.
2. Pick a deck and round length, then press **Start round**.
3. Hold the phone flat on your forehead, screen facing your friends.
4. Nod **down** for a correct guess or **up** to skip. If motion access isn't
   available, use the **Correct** and **Skip** buttons along the bottom.
5. After the timer ends you get a score, a word-by-word review, and a best score saved
   in the browser. To stop early, press and hold the timer.

To play without the browser's bars, add the game to your home screen: on iPhone, tap
**Share**, then **Add to Home Screen**; on Android, use the browser menu. Over HTTPS it also
works offline after the first visit.

The version is shown at the bottom of the menu; `-dev` marks a local `cargo run` build.
See [`CHANGELOG.md`](CHANGELOG.md) for what changed.

There are 12 built-in decks of 100 words each: Animals, Food & Drink, Everyday Actions,
Places, Sports & Hobbies, Music & Instruments, Jobs & Roles, Nature & Outdoors, Household
Objects, Fairy Tales & Characters, I'm so random (a bit of everything), and Rudeboi (18+).
All are family-friendly **except Rudeboi (18+)**, which has cheeky adult humour and no age
prompt. They live in `data/decks.json`; see [`docs/PRODUCT_SPEC.md`](docs/PRODUCT_SPEC.md)
§4 for the content rules. You can also add custom decks on the home screen; they are saved in the browser's local
storage on that device.

## Deployment

Docker + Cloudflare Tunnel gives phones a trusted HTTPS origin (needed for tilt).
The included `Dockerfile` builds a release image and `docker-compose.yml` runs it on
port 3000:

```sh
docker compose up -d --build
```

Open <http://localhost:3000>. To stop the container, run `docker compose down`. To build
and run without Compose:

```sh
docker build -t onmyhead .
docker run -d --name onmyhead --restart unless-stopped -p 3000:3000 onmyhead
```

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for Cloudflare Tunnel setup and HTTPS
notes.

### Tilt controls need HTTPS

Mobile browsers only expose motion sensors in a secure context. `http://localhost` is
secure, but a phone visiting `http://<your-computer-ip>:3000` is not — there the game
falls back to on-screen buttons. To use tilt on real phones, serve the app over HTTPS (for
example behind Caddy, a reverse proxy with a trusted certificate, or a private HTTPS
network such as Tailscale). Many phones also require the page to ask permission for
motion sensors; the game prompts for this when you tap **Start round**.

## Run

```sh
cargo run
```

The server binds `0.0.0.0:3000` so phones on the same Wi-Fi can reach it via your
computer's LAN IP. Override with `BIND_ADDR`:

```sh
BIND_ADDR=127.0.0.1:8080 cargo run
```

Rust stable is required (installed via [rustup](https://rustup.rs)); in a fresh shell
you may need `source "$HOME/.cargo/env"` first. No Node.js, build step, or database is
required.

## Checks

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

Run one test with `cargo test health_reports_ok` (see `tests/http.rs`).

## Project layout

| Path | Purpose |
| --- | --- |
| `src/main.rs` | Server bootstrap: env filter, `BIND_ADDR`, graceful shutdown |
| `src/lib.rs` | `app()` router and HTTP handlers; shared by `main` and tests |
| `src/decks.rs` | Deck type, built-in deck parsing, and data validation tests |
| `src/assets.rs` | Compiles `web/` files into the binary |
| `data/decks.json` | Built-in word lists compiled into the server |
| `web/` | Plain mobile-first HTML/CSS/JS — game loop, tilt detection, custom decks |
| `web/sw.js`, `web/manifest.webmanifest`, `web/icons/` | Home screen app and offline play |
| `tests/http.rs` | Integration tests calling the router in-process |
| `docs/PRODUCT_SPEC.md` | Gameplay contract, deck library, content rules |
| `CHANGELOG.md` | What changed in each version |
| `docs/MISTAKES.md` | Log of past mistakes and lessons |
| `docs/DEPLOYMENT.md` | Docker + Cloudflare Tunnel deployment |
| `Dockerfile` | Multi-stage release container |

Frontend files are embedded at compile time, so restart `cargo run` after editing
anything in `web/` or `data/decks.json`.

## License

Code and original game content are licensed under **AGPL-3.0-or-later**; see
[`LICENSE`](LICENSE). The licence keeps the project open and requires distributed
derivatives and network-hosted modified versions to share their source under the same
terms. It does not by itself prohibit commercial use — if you want to forbid
repackaging or paid hosting entirely, a custom licence or additional terms would be
needed. Sound effects, images, and any imported third-party word lists must be
original or compatibly licensed.
