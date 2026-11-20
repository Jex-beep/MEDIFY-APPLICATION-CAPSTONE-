# Deploying the web client and the server (containers)

The manuscript (pp. 100–102) places the web client and the scheduled server component in separate containers behind a reverse proxy on one VPS, run with the Docker Compose plugin, with only ports 80 and 443 open. The database, sign-in and realtime stay on the managed Supabase project (p. 101), so there is no database container. This page covers building and running those containers. The outside accounts themselves (Supabase Cloud, the VPS) are in `docs/dev/going-live.md`.

## What is in the repository

| File | What it is |
|---|---|
| `server/Dockerfile` | The server image: `node:24-alpine`, production dependencies only, `src/` and `scripts/`, runs as the `node` user on port 8787, health check on `/health`. |
| `server/.dockerignore` | Keeps `node_modules`, every dot-file and dot-directory (so `.env` files too) and tests out of the server image. |
| `Dockerfile.web` | The web client image. Stage 1 (`node:24-alpine`) runs `npx expo export -p web` into `dist/`; stage 2 (`caddy:2-alpine`) serves those files. |
| `.dockerignore` | Keeps `node_modules`, every dot-file and dot-directory (so local `.env` files too), docs, the server and tests out of the web build. |
| `deploy/web.Caddyfile` | Inside the web container: serves `/srv`, any unknown path answered with `index.html` so the app's router handles it in the browser. |
| `deploy/Caddyfile` | The reverse proxy: `medify-app.online` to the web container, `api.medify-app.online` to the server. |
| `deploy/compose.yaml` | The three services `web`, `server`, `proxy`, and the volumes holding the proxy's certificates. |

Caddy serves the static files as well as proxying: one server and one configuration language for both containers, and it obtains and renews the TLS certificates by itself (NFR-19).

Node 24 LTS is used in both images (Node 20 left support in April 2026); `server/package.json` asks for Node 22 or later.

## What it needs

**Build arguments of the web image** (public by design, bundled into the page; the database's row-level security protects the data):

| Variable | Value |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | the Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | the anon (publishable) key, never the service-role key |

Put them in the shell or in `deploy/.env` (Compose reads it; do not commit it). The build stops if either is missing. Local `.env` files are not copied into the build, so only these values reach the bundle.

**The server's environment**: `server/.env`, copied from `server/.env.example` and filled in on the host (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and the drivers). Compose passes it to the server container as it is; nothing secret is written into `compose.yaml` or into an image. Another path can be given with `SERVER_ENV_FILE=/path/to/file`. Leave `SWEEP_TRIGGER_TOKEN` unset in production: `/internal/run-sweep` is then refused by the server itself.

**Optional**: `WEB_DOMAIN` and `API_DOMAIN` (defaults `medify-app.online` and `api.medify-app.online`).

## Build and run

From the repository root on the host:

```bash
docker compose -f deploy/compose.yaml config        # check the merged configuration
docker compose -f deploy/compose.yaml up -d --build # build both images and start all three
docker compose -f deploy/compose.yaml ps            # the server shows "healthy" after about 30 s
docker compose -f deploy/compose.yaml logs -f server
```

To update after a change: `git pull`, then the same `up -d --build`. To stop: `docker compose -f deploy/compose.yaml down` (the certificate volumes are kept).

The participant erasure command runs inside the server container: see `docs/dev/participant-erasure.md`.

## DNS and ports (p. 102)

- A records for `medify-app.online` and `api.medify-app.online` pointing at the VPS.
- Inbound 80 and 443 only, open in the VPS firewall. Only the `proxy` container publishes ports; `web` and `server` are reachable only on the Compose network.
- Port 80 is needed for the certificate challenge and redirects to HTTPS.
- The certificates are requested the first time the proxy starts with the DNS in place; until then the proxy logs certificate errors and the sites do not answer over HTTPS.

## Trying the images locally

The server against the local stack (the key from `npx supabase status`, set for that run only):

```bash
docker build -t medify-server server
docker run --rm -p 18787:8787 -e SUPABASE_URL=http://host.docker.internal:54321 \
  -e SUPABASE_SERVICE_ROLE_KEY=<local service-role key> medify-server
curl http://127.0.0.1:18787/health
```

The web client:

```bash
docker build -f Dockerfile.web -t medify-web \
  --build-arg EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
  --build-arg EXPO_PUBLIC_SUPABASE_ANON_KEY=<local anon key> .
docker run --rm -p 18080:80 medify-web   # then open http://localhost:18080
```

The full Compose file with the proxy is not meant for a local machine: the proxy asks for real certificates for the two domains.

## What waits for Hostinger

- The VPS itself, Docker and the Compose plugin on it, and the firewall rules.
- The domain's DNS records.
- The hosted Supabase project and its keys (`docs/dev/going-live.md` section 1).
- Pushing images to a registry and building them in CI on a tagged release: deferred until a registry is chosen. For now the images are built on the host.
