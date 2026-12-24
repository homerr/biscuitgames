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
- No volumes or database are needed; scores and custom decks live in each phone's
  browser localStorage.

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
