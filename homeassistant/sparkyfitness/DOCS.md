# SparkyFitness Home Assistant app

Home Assistant renamed "add-ons" to "apps" in 2026.2; this is the same thing.

This app runs the SparkyFitness **server** (web app, API, and PostgreSQL)
inside Home Assistant OS. It is the HA equivalent of the Docker Compose
install — not the mobile app.

The reporter of [#2383](https://github.com/CodeWithCJ/SparkyFitness/issues/2383)
wanted something like Mealie or Donetick: one-click install from the app
store, no second Raspberry Pi.

## Installation

1. In Home Assistant, open **Settings → Apps** and then the app store.
2. Open the three-dot menu (top right) → **Repositories**.
3. Add `https://github.com/CodeWithCJ/SparkyFitness` and wait for the store
   to refresh (the first fetch clones this whole git repo and can take a
   minute).
4. Find **SparkyFitness**, install it, and wait for the image build. The
   app **reuses the published Docker images**; it does not compile the
   app on your Pi, but the first pull is still several hundred MB.
5. Open the **Configuration** tab:
   - Set **Public URL** to how you will actually open the app, for example
     `http://homeassistant.local:3004` or `http://192.168.1.50:3004`.
   - Set **Timezone** to your TZ name (`America/New_York`, `Europe/Brussels`, …).
6. Start the app. The first boot initializes the database and can take a
   couple of minutes, especially on a Pi.
7. Open the web UI via the app **Open Web UI** button, or visit
   `http://homeassistant.local:3004`.
8. Create your account. Optionally set **Admin email** to that address and
   restart so the user becomes an admin, then enable **Disable signup**.

## Testing a branch (before it is on `main`)

Add the repository with the branch name after a `#`, for example
`https://github.com/<owner>/<repo>#<branch>`, then install the app from it.
Home Assistant offers an update only when `version` in `config.yaml` changes;
to pick up other changes on the branch, use **Rebuild** in the app's menu.

Do not uninstall the app to refresh it: that deletes its data, including the
database. Make a Home Assistant backup first if you have to.

## Mobile app

The iOS and Android apps accept only an `https://` server address, and this
app serves plain `http://` on port 3004. To use the phone app, put an HTTPS
reverse proxy with a trusted certificate in front of it, for example the
**Nginx Proxy Manager** app:

1. Add a proxy host such as `sparky.example.com` that forwards to your Home
   Assistant machine's IP address, port `3004`, scheme `http`, with an SSL
   certificate.
2. Set **Public URL** to `https://sparky.example.com` and restart this app.
3. Enter the same address in the phone app.

A Home Assistant Ingress URL (`/api/hassio_ingress/…`) does not work in the
phone app: it needs a signed-in Home Assistant session.

On Android 13+, allow **Alarms & reminders** if you want rest-timer alerts
on time.

## Sidebar

The app uses Home Assistant **Ingress**, so it gets a real sidebar entry
automatically — no dashboard to create, no `configuration.yaml` editing,
and (unlike a plain `http://` iframe) it works over HTTPS too, including
through **Nabu Casa Cloud remote access**, because Ingress is proxied
through Home Assistant Core's own connection rather than needing its own
certificate.

- Icon and sidebar entry appear as soon as the app is installed and
  started. If you don't want it in the sidebar, use the app's own
  **Show in sidebar** toggle on its Info page (this is a stock Supervisor
  feature for any Ingress app, not something this app adds).
- Click the app, or **Open Web UI**, to open it embedded in the Home
  Assistant UI.
- This is on top of, not instead of, direct port access — **Public URL**
  (`http://homeassistant.local:3004` by default) still works for opening
  SparkyFitness in its own tab, and is still what the mobile app's HTTPS
  proxy points at (see [Mobile app](#mobile-app)).

### How this works without changing the shared frontend

SparkyFitnessFrontend (used by every install method — Docker Compose,
Helm, this app, and the mobile app's web view) builds root-absolute
asset and API paths (`/assets/...`, `/api/...`). Under Ingress, Home
Assistant serves the page from a per-install path like
`/api/hassio_ingress/<token>/`; a browser resolves those root-absolute
paths against Home Assistant's own origin instead, bypassing Ingress
entirely and 404ing.

Rather than changing that shared frontend source, this app's own
`Dockerfile` post-processes the already-built static files (copied from
the published `codewithcj/sparkyfitness` image) with
[`patch-ingress-paths.sh`](patch-ingress-paths.sh):

- `index.html` gets a `<base href="/">` tag, which `nginx.conf` rewrites
  per request to the `X-Ingress-Path` prefix, and its asset references
  become relative to it.
- [`ingress-shim.js`](ingress-shim.js) loads before the app and, only
  under Ingress, prefixes the bundle's remaining root-absolute requests
  (API calls, sign-in, translations, images, lazily loaded CSS) with that
  prefix.
- React Router and the sign-out redirect get the prefix as their base
  path, so pages, deep links, and reloads stay inside the panel.

Nginx only honours `X-Ingress-Path` from the Supervisor (`172.30.32.2`).
Under Ingress the browser's origin is Home Assistant's own URL, so nginx
also presents **Public URL** as the origin on API calls; without that,
sign-in would be rejected as coming from an untrusted origin. Direct port
access never has the header, so `<base href="/">` stays untouched and the
app behaves exactly as before. No other deployment is affected, because
nothing outside this app's image runs that patch.

Emailed links (password reset, magic link) and third-party OAuth callbacks
(Fitbit, Withings, and so on) still point at the address the page was
opened from, which under Ingress is Home Assistant. Start those flows from
**Public URL** instead of the sidebar panel.

This is intentionally brittle-but-loud: if a future frontend release
changes how these paths get bundled, the patch script fails the Docker
build (rather than silently shipping a broken sidebar), which is your
signal to update the patterns in `patch-ingress-paths.sh`.

## Configuration

These map to the app **Configuration** tab in Home Assistant.

| Option | Meaning |
| --- | --- |
| Public URL | CORS / Better Auth origin. Must match the URL in your browser, or the `https://` address the mobile app uses. |
| Timezone | Server TZ database name. |
| Disable signup | Block new registrations after you have created your user. |
| Admin email | If set, that user is granted admin on server start. |
| Log level | `ERROR` (default), `WARN`, `INFO`, or `DEBUG`. |
| Extra trusted origins | Comma-separated extra origins (another LAN hostname, a reverse proxy URL). |
| Allow private-network AI URLs | Let non-admin users point custom AI providers at LAN IPs. |
| Public API docs | Expose Swagger without login. |
| Force email login | Fail-safe so OIDC cannot lock you out. |
| Disable email login | Hide password login (use with OIDC). |
| **Enable Garmin** | Starts the Garmin Connect microservice in this app. Link Garmin from SparkyFitness **Settings → External providers** after it is up. |
| Garmin China region | Use garmin.cn. |
| Email host / port / TLS / user / password / from | SMTP for password resets. Leave blank to disable mail. |
| Extra environment variables | Any other `SPARKY_FITNESS_*` / `GARMIN_*` / proxy var from the [environment variables list](https://codewithcj.github.io/SparkyFitness/install/environment-variables). Example name `SPARKY_FITNESS_OIDC_ISSUER_URL`. |

Database passwords and encryption keys are **generated on first start** and
stored in the app `/data` volume (`secrets.env`). Do not delete that
volume. Changing generated secrets after the first start will lock you out
of encrypted data and 2FA. You can override them via Extra environment
variables if you really need to.

LAN CORS is enabled automatically (`ALLOW_PRIVATE_NETWORK_CORS`), so a
browser on `http://192.168.x.x:3004` works even when Public URL is
`http://homeassistant.local:3004`.

## Persistence and backups

Home Assistant backups include the app's `/data` directory (PostgreSQL,
uploads, backups, secrets). The app is stopped while it is backed up and
started again afterwards, so the database in the backup is complete. Do not
treat a reinstall without `/data` as an upgrade.

## Updating

The app version is the SparkyFitness release it runs. Home Assistant offers an
update when a new release reaches the app repository; updating rebuilds the
app from that release's images and keeps `/data`. If an update fails because
an image is not found, the release's images are still being published: try
again later. The version you have keeps running.

## Why not HACS?

**HACS** is for frontend cards and Python integrations. This is a
Supervisor **app** (a container), which is what Mealie and Donetick use
to host an app. See [Sidebar](#sidebar) above for how the app gets a
native Ingress sidebar panel without HACS.

## Hardware

Tested design target: HAOS on Raspberry Pi 5 (aarch64) and amd64. The
app needs roughly 1 GB RAM free on top of Home Assistant. 32-bit ARM
(armv7) is not supported — those images are not published.

Garmin Connect sync is optional: turn on **Enable Garmin** in the
Configuration tab. First app install is slower because the Garmin Python
dependencies are built into the image.

## Alternative: Portainer

If you already run the Portainer app, you can keep using
[the Portainer compose guide](https://codewithcj.github.io/SparkyFitness/install/portainer)
instead. This app exists so you do not have to.
