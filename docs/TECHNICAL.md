# Technical notes

For developers and anyone hosting their own copy. For what the game is and how to play, see
the [README](../README.md).

On My Head is a single Rust binary that serves a plain HTML/CSS/JS frontend and the
built-in decks. No Node.js, frontend build step or database is required.

## Run it locally

You need stable Rust, installed with [rustup](https://rustup.rs). In a fresh shell you may
need `source "$HOME/.cargo/env"` first.

```sh
cargo run
```

Then open <http://localhost:3000>. The server binds `0.0.0.0:3000`, so phones on the same
Wi-Fi can reach it via your computer's LAN IP. Override the address with `BIND_ADDR`:

```sh
BIND_ADDR=127.0.0.1:8080 cargo run
```

Frontend files and decks are embedded at compile time, so restart `cargo run` after editing
anything in `public/onmyhead/`.

The Rust server only serves the game. To preview the whole static site, landing page
included, see [DEPLOYMENT.md](DEPLOYMENT.md#preview-it-locally).

## Docker

The `Dockerfile` builds a release image, and `docker-compose.yml` runs it on port 3000:

```sh
docker compose up -d --build
```

Open <http://localhost:3000>. To stop the container, run `docker compose down`. To build
and run without Compose:

```sh
docker build -t onmyhead .
docker run -d --name onmyhead --restart unless-stopped -p 3000:3000 onmyhead
```

Set `CONTACT_EMAIL` to show a contact address on the privacy and terms pages.

For public hosting with Docker and a Cloudflare Tunnel, see
[DEPLOYMENT.md](DEPLOYMENT.md).

## HTTPS and tilt controls

Mobile browsers only expose motion sensors in a secure context. `http://localhost` counts,
but a phone visiting `http://<your-computer-ip>:3000` does not: there the game falls back to
the on-screen buttons. To use tilt on real phones, serve the app over HTTPS, for example
through a [Cloudflare Tunnel](DEPLOYMENT.md#cloudflare-tunnel), Caddy or another reverse
proxy with a trusted certificate, or a private HTTPS network such as Tailscale.

Many phones also require the page to ask permission for motion sensors; the game does this
when you tap **Start round**.

Offline play needs HTTPS or localhost too. Debug builds (`cargo run`) do not register the
service worker, so test it with `cargo run --release`.

## Checks

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

Run one test with `cargo test health_reports_ok` (see `tests/http.rs`). After editing the
JavaScript, `node --check public/onmyhead/app.js` checks its syntax if you have Node installed.

## Project layout

| Path | Purpose |
| --- | --- |
| [`src/main.rs`](../src/main.rs) | Server bootstrap: `BIND_ADDR`, graceful shutdown |
| [`src/lib.rs`](../src/lib.rs) | `app()` router and HTTP handlers; shared by `main` and tests |
| [`src/decks.rs`](../src/decks.rs) | Built-in decks and the tests that validate them |
| [`src/pages.rs`](../src/pages.rs) | Fills in the privacy and terms pages, including `CONTACT_EMAIL` |
| [`src/assets.rs`](../src/assets.rs) | Compiles `public/onmyhead/` files into the binary |
| [`public/`](../public) | The whole public site: landing page, `404.html` and `_headers` for Cloudflare Pages |
| [`public/onmyhead/decks.json`](../public/onmyhead/decks.json) | Built-in word lists |
| [`public/onmyhead/`](../public/onmyhead) | Mobile-first HTML/CSS/JS: game loop, tilt detection, custom decks |
| `sw.js`, `manifest.webmanifest`, `icons/` in there | Home screen app and offline play |
| [`scripts/`](../scripts) | Build and publish the static site |
| [`tests/http.rs`](../tests/http.rs) | Integration tests calling the router in-process |
| [`Dockerfile`](../Dockerfile) | Multi-stage release container |
| [`docs/PRODUCT_SPEC.md`](PRODUCT_SPEC.md) | Gameplay contract, deck library, content rules |
| [`docs/DEPLOYMENT.md`](DEPLOYMENT.md) | Cloudflare Pages, or Docker + Cloudflare Tunnel |
| [`docs/HANDOFF.md`](HANDOFF.md) | Where things stand and what is left to do |
| [`docs/MISTAKES.md`](MISTAKES.md) | Log of past mistakes and lessons |
| [`CHANGELOG.md`](../CHANGELOG.md) | What changed in each version |

## Decks

Built-in decks live in `public/onmyhead/decks.json`; the data format and content rules are in
[PRODUCT_SPEC.md §4](PRODUCT_SPEC.md#4-built-in-deck-library). Custom decks are stored only
in the browser's local storage.

## Versions

The version is shown at the bottom of the menu; `-dev` marks a local `cargo run` build. See
the [changelog](../CHANGELOG.md) for what changed and
[PRODUCT_SPEC.md §5](PRODUCT_SPEC.md#5-versioning) for when to bump it.

## Licence

Code and original game content are licensed under **AGPL-3.0-or-later**; see
[`LICENSE`](../LICENSE). The licence keeps the project open and requires distributed
derivatives and network-hosted modified versions to share their source under the same
terms. It does not by itself prohibit commercial use: forbidding repackaging or paid
hosting entirely would need a custom licence or additional terms. Sound effects, images and
any imported third-party word lists must be original or compatibly licensed.
