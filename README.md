# weatherstar

Interactive installer that turns a headless Debian or Raspberry Pi OS machine into a
[WeatherStar 4000+](https://github.com/netbymatt/ws4kp) kiosk: X and Chromium start at
boot and show the forecast full screen.

```sh
curl -fsSL https://weatherstar.ryanwarner.xyz | sh
```

The bootstrap installs bun, clones this repo to `~/weatherstar` and runs the installer.
Arguments after `--` go to the installer, for example `sh -s -- --help`.

To rehearse first, on any OS:

```sh
curl -fsSL https://weatherstar.ryanwarner.xyz | sh -s -- --dry-run
```

A dry run walks through every prompt with real geocoding and real detection, then
prints the commands, files and config it would create, and changes nothing. On the Pi
it previews the migration of an existing setup.

An install starts both services and checks them, so no reboot is needed. Reboot once
to confirm the kiosk comes up on its own.

## What it asks

| Step | Prompts | Defaults |
|---|---|---|
| Location | search (address, city, ZIP, place) or `lat, lon` | none |
| Display | output, resolution, display mode | detected connector and its preferred mode |
| Playback | units, speed, volume, music, scan lines, custom text | US, normal, 75, off, on |
| Displays | 13 on/off toggles | upstream defaults (travel and hourly off) |
| System | port, hostname, timezone | 8080, keep, timezone of the location |

Location search uses ArcGIS, the geocoder the app's own search box uses. The point is
then checked against `api.weather.gov`, which confirms coverage and names the NWS
office, radar site and timezone before anything is installed.

## Config

All values live in `~/weatherstar/config`, copied from `config.example`. `WSQS_*` keys
map 1:1 to the app's Share-tab permalink (prefix dropped, underscores become dashes), so
a permalink can be pasted in and new upstream options need no installer change. The same
file is read by systemd (`EnvironmentFile`), by `xinitrc` and by the installer.

To change settings later, run `bun install.ts` in the repo (prompts keep the current
values) or edit `config` and restart:

```sh
sudo systemctl restart ws4000@$USER weatherstar-kiosk@$USER
```

A scripted install needs no prompts:

```sh
curl -fsSL https://weatherstar.ryanwarner.xyz | sh -s -- --config ./config --yes
```

## Files

| File | Role |
|---|---|
| `bootstrap.sh` | curlable entry point |
| `install.ts`, `lib/` | the installer (bun + `@clack/prompts`) |
| `config.example` | every key with its options |
| `xinitrc` | X session: blanking off, `xrandr`, matchbox, unclutter, Chromium kiosk |
| `ws4000@.service` | the app server, `bun index.mjs` with `DIST=1` |
| `weatherstar-kiosk@.service` | X and Chromium as a logged-in session on tty1 |
| `worker.ts`, `alchemy.run.ts` | the install URL |

The installer symlinks `xinitrc` and both units from the repo, so `git pull` changes the
running setup on the next restart. The units are templates (`ws4000@<user>`), which is
what lets a static file carry a per-user `User=`. The kiosk unit uses `PAMName=login`
(the `weston@.service` pattern) so Xorg runs as the user and gets DRM master from logind,
and so a crashed browser restarts.

`bun install.ts --update` pulls, rebuilds and restarts ws4kp.

## Install URL

`https://weatherstar.ryanwarner.xyz` is a Cloudflare Worker on a custom domain. It
serves `bootstrap.sh` from `main` to `curl` and a small page to browsers; any other path
proxies the same path on `main`, so `https://weatherstar.ryanwarner.xyz/config.example`
works too. Edits are live as soon as they are pushed.

```sh
bun run deploy
```

This needs the Alchemy Cloudflare profile on the workstation (`bunx alchemy profile`);
add `--yes` to skip the approval prompt. DNS and the certificate are created with the
Worker.

## Requirements

Debian 12 or Raspberry Pi OS, 64-bit, arm64 or amd64, run as the kiosk user with sudo.
Ubuntu is refused because its `chromium-browser` is a snap stub.
