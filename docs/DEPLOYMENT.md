# Deployment

The app is a single Rust binary with embedded frontend assets and decks. Run it in
Docker and expose it through a Cloudflare Tunnel so phones reach it over HTTPS
(required for tilt motion sensors).

## Docker

```sh
docker build -t onmyhead .
docker run -d --name onmyhead --restart unless-stopped -p 127.0.0.1:3000:3000 onmyhead
curl http://127.0.0.1:3000/api/health
```

- The container listens on `0.0.0.0:3000` via `BIND_ADDR` (set in the Dockerfile).
- Binding the host port to `127.0.0.1` keeps it off the LAN when Cloudflare handles
  public access. Use `-p 3000:3000` only if you also want direct LAN access (button
  fallback only, no tilt over HTTP).
- `docker-compose.yml` also makes the filesystem read-only, drops all capabilities and
  limits memory and processes. With `docker run`, add `--read-only --cap-drop ALL
  --security-opt no-new-privileges --memory 64m --pids-limit 64`.
- No volumes or database are needed; scores and custom decks live in each phone's
  browser localStorage.

## Contact address and legal pages

Set `CONTACT_EMAIL` to the address to show on `/privacy` and `/terms`. It is read at
startup, so restart after changing it. It is shown publicly, so use an address you are
happy for anyone to see.

```sh
CONTACT_EMAIL=hello@example.com docker compose up -d --build
```

Compose also reads it from a `.env` file, which git and Docker ignore. With `docker run`,
add `-e CONTACT_EMAIL=hello@example.com`. Only a plain `name@example.com` is accepted: the
server will not start with anything else, and warns if it is unset.

If you host your own copy, **review both pages before making it public**. They describe
this copy's setup: one private individual in the UK, served through Cloudflare, with no
request logs. Edit `web/privacy.html` and `web/terms.html` to match yours, then rebuild.
Change or remove the tip link in `web/index.html` too, or tips go to the original author.

## Cloudflare Tunnel

### Quick tunnel (temporary URL)

```sh
cloudflared tunnel --url http://localhost:3000
```

Open the generated `https://…trycloudflare.com` URL on phones. Good for testing; the
URL changes each run.

### Named tunnel (stable hostname)

```sh
cloudflared tunnel login
cloudflared tunnel create onmyhead
cloudflared tunnel route dns onmyhead game.example.com
```

`~/.cloudflared/config.yml`:

```yaml
tunnel: onmyhead
credentials-file: /home/you/.cloudflared/<tunnel-id>.json
ingress:
  - hostname: game.example.com
    service: http://localhost:3000
  - service: http_status:404
```

```sh
cloudflared tunnel run onmyhead
```

For a persistent service, run `cloudflared` under systemd/Docker or install it as a
service (`sudo cloudflared service install` with the config in `/etc/cloudflared/`).

## Notes

- HTTPS terminates at Cloudflare; the Rust app serves plain HTTP internally.
- Tilt controls only work on HTTPS origins (or `localhost`). Opening the server via
  `http://<lan-ip>:3000` falls back to on-screen buttons.
- Health check endpoint: `GET /api/health` → `{"status":"ok"}`.
- The server sends its own security headers, including a Content-Security-Policy that
  allows only its own files. Cloudflare features that inject scripts (Web Analytics,
  Rocket Loader) will be blocked by it; leave them off.
- HSTS is not sent, so that plain HTTP self-hosting keeps working. On a public hostname,
  turn it on in Cloudflare (SSL/TLS → Edge Certificates), along with "Always Use HTTPS".
- There is no rate limiting or slow-connection timeout in the server: it relies on
  Cloudflare for both. Do not expose port 3000 straight to the internet.
- The server logs when it starts and stops, not individual requests.
