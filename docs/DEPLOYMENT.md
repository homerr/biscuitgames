# Deployment

There are two ways to host the game. Both use the same files.

| | Cloudflare Pages | Docker + Cloudflare Tunnel |
| --- | --- | --- |
| Serves | Landing page at `/`, game at `/onmyhead/` | Game only, at `/` |
| Your own server | Not needed | Must stay on |
| Used for | biscuitgames.uk | Self-hosting |

Both give phones HTTPS, which tilt controls need.

## Cloudflare Pages

`public/` mirrors the live site. `scripts/build-site.sh` copies it to `dist/`, filling in the
version and contact address, and `scripts/deploy-site.sh` builds and uploads it with
Cloudflare's Wrangler. Pages cannot connect to a self-hosted Forgejo, so the code stays
private and only `dist/` is uploaded.

### One-time setup

1. **Domain.** Add `biscuitgames.uk` as a site in Cloudflare and point the registrar's
   nameservers at the two Cloudflare gives you.
2. **Contact address.** Email Routing can forward, say, `hello@biscuitgames.uk` to your own
   inbox, so your real address is not public.
3. **API token.** Under My Profile → API Tokens, create a custom token with the single
   permission Account → Cloudflare Pages → Edit. Note your account ID as well.
4. **Project.** Create it once, from any machine with Node 22.19 or later:
   ```sh
   export CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=...
   npx wrangler@4 pages project create biscuitgames --production-branch=main
   ```
   Or with Docker instead of Node:
   ```sh
   docker run --rm -e CLOUDFLARE_API_TOKEN -e CLOUDFLARE_ACCOUNT_ID node:24-bookworm \
     npx --yes wrangler@4 pages project create biscuitgames --production-branch=main
   ```
5. **First deploy.** See below.
6. **Connect the domain.** In Workers & Pages → `biscuitgames` → Custom domains, add
   `biscuitgames.uk`. Do it there, not by adding a DNS record yourself, which gives a 522
   error.
7. **One address only.** In Bulk Redirects, send `www.biscuitgames.uk` and the project's
   `pages.dev` address to `https://biscuitgames.uk` (301; preserve the query string and path
   suffix, subpath matching). `www` also needs a proxied `A` record to `192.0.2.1`. Scores
   and decks are kept per address, so people should only ever see one.
8. **Zone settings.** Turn on Always Use HTTPS. Leave Web Analytics and Rocket Loader off:
   the Content-Security-Policy blocks them.

### Deploy from your machine

```sh
export CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... CONTACT_EMAIL=hello@biscuitgames.uk
scripts/deploy-site.sh
```

It uses `npx` if you have Node, otherwise Docker. Set `PAGES_PROJECT` if the project is not
called `biscuitgames`.

### Deploy from Forgejo

`.github/workflows/deploy.yml` runs the same script on every push to `main` that changes the
site, or by hand from the Actions tab. It needs:

- a registered Forgejo runner with the label `ubuntu-latest` that can run containers
- in the repository's Settings → Actions, the secrets `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID`, and the variable `CONTACT_EMAIL`

Forgejo ignores `.github/workflows` if `.forgejo/workflows` exists, so keep them together.

### Preview it locally

```sh
CONTACT_EMAIL=hello@example.com scripts/build-site.sh
docker run --rm -it -p 127.0.0.1:8788:8788 -v "$PWD/dist:/site:ro" -w /tmp node:24-bookworm \
  npx --yes wrangler@4 pages dev /site --ip 0.0.0.0
```

Then open <http://localhost:8788>.

### Check it after a deploy

```sh
curl -sI https://biscuitgames.uk/onmyhead/ | grep -i content-security
curl -sI https://biscuitgames.uk/onmyhead/manifest.webmanifest | grep -i content-type
curl -s https://biscuitgames.uk/onmyhead/ | grep 'app-version'
# Both should answer 301 with location: https://biscuitgames.uk/onmyhead/
curl -sI https://www.biscuitgames.uk/onmyhead/ | grep -iE '^(HTTP|location)'
curl -sI https://biscuitgames.pages.dev/onmyhead/ | grep -iE '^(HTTP|location)'
```

On a phone: play two rounds with tilt, add the game to the home screen, then open it in
aeroplane mode.

To undo a bad release, use Rollback on an earlier production deployment in the Pages project.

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
request logs. Edit `privacy.html` and `terms.html` in `public/onmyhead/` to match yours, then rebuild.
Change or remove the tip link in `public/onmyhead/index.html` too, or tips go to the original author.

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
