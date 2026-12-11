# Web app (PWA)

The iPhone uses the Flutter web build installed from the browser instead of a
native iOS app. The same build also works on Android and desktop browsers.

## Why

- A sideloaded iOS app stops working after 7 days without a paid Apple
  developer account.
- One web deployment updates every phone at once and needs no app store.

## Addresses

| Environment | URL                                       | Backend               |
|-------------|-------------------------------------------|-----------------------|
| prod        | `https://besztia.tail218f8.ts.net:8096`   | `zakupy-backend-prod` |
| dev         | `https://besztia.tail218f8.ts.net:8097`   | `zakupy-backend-dev`  |

Both are reachable only inside the tailnet.

## How it is served

```text
phone --HTTPS--> tailscale serve :8096/:8097
             --> 127.0.0.1:8180/8181 (gateway Caddy)
                   static file exists? -> /opt/zakupy/web/<env>
                   otherwise           -> backend API
```

- The app and the API share one origin, so there is no CORS and the web build
  needs no `API_BASE_URL`: it calls the API on `Uri.base.origin`.
- A PWA needs HTTPS. `tailscale serve` provides it with the tailnet certificate.
- The plain-HTTP API endpoints used by the Android app (`:80` prod, `:8080` dev)
  are unchanged.
- All files are served with `Cache-Control: no-cache`. Flutter web file names
  are not content-hashed, so browsers revalidate with ETags instead.

## Deployment

`.github/workflows/web-deploy.yml` runs on pushes touching `mobile/**`:

1. GitHub-hosted runner: `flutter test`, `flutter build web --release`.
2. Self-hosted runner: `infra/ubuntu/scripts/deploy-web.sh` swaps the build
   into `/opt/zakupy/web/dev` (branch `develop`) or `/opt/zakupy/web/prod`
   (branch `main`).

The gateway Caddy mounts `/opt/zakupy/web` read-only, so no container restart
is needed after a web deploy.

## One-time host setup

`tailscale serve` is host configuration, not part of Docker Compose. Run once
on the host (it persists across reboots):

```bash
tailscale serve --bg --https=8096 http://127.0.0.1:8180
tailscale serve --bg --https=8097 http://127.0.0.1:8181
tailscale serve status
```

Ports 443 and 8443 on this host are already used by other services.

## Installing on a phone

- iPhone: open the prod URL in Safari, Share → Add to Home Screen. The home
  screen app has its own storage, so sign in again there.
- Android: open the URL in Chrome, menu → Install app.

## Behaviour notes

- Lists refresh every 30 seconds while the app is visible and immediately when
  it comes back to the foreground.
- Sessions last 365 days from sign-in.
- Dev only: emails listed in `AUTH_CODELESS_EMAILS` (GitHub secret in the
  `backend-dev` environment) sign in right after entering the email, with no
  code. Trade-off: the dev API is also reachable over plain HTTP from the home
  LAN, so anyone on that network who knows one of these emails can sign in to
  dev as that user. Prod never sets this variable.

## Design

The app is used as an installed PWA on two phones (Pixel and iPhone 15), so
the layout targets phone widths only.

- Dark theme by default ("tryb w sklepie"); light and system remain in the
  theme menu.
- Main actions ("Nowa lista", "Dodaj produkt") are full-width buttons at the
  bottom, inside the safe area.
- Tapping a product checks it off. Long press or the pencil edits it, swipe
  left deletes it.
- Products are grouped by category (the item icon) and the list shows a
  progress bar; "Do kupienia" hides checked products, "Wszystko" shows them.
- Adding happens in a bottom sheet with a name field and frequent products;
  the full editor (quantity, category, comment) is one tap away.
