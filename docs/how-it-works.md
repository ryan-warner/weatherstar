# How it works

## What an install does

1. Installs X, Chromium, matchbox and unclutter with `--no-install-recommends`:
   `xserver-xorg-core xserver-xorg-video-all xserver-xorg-input-all xinit xauth
   x11-xserver-utils chromium-browser unclutter matchbox-window-manager fonts-dejavu-core`.
   `fonts-dejavu-core` is there so text renders on a minimal image.
2. Installs bun to `~/.bun` when it is missing. A bun that is already on PATH is linked
   into `~/.bun/bin` instead, because the server unit calls that path.
3. Clones ws4kp (`--depth 1`) to `~/ws4kp`, then `bun install` and `bun run build`. The
   build is skipped while `dist/index.html` exists, unless `--rebuild` is passed or the
   re-run prompt asks for it.
4. Writes `config` next to the installer. See [config.md](config.md).
5. Symlinks `xinitrc` to `~/.xinitrc` and both units into `/etc/systemd/system`. An
   existing regular `~/.xinitrc` is moved to `~/.xinitrc.bak`.
6. Sets `multi-user.target` as the default and disables any display manager with
   `--now`. The System step asks first, because stopping it closes a desktop session.
7. Moves aside what would conflict with the kiosk: the getty autologin drop-in and an
   old `ws4000.service` go to `.bak`, a running Xorg of the same user is stopped.
8. Runs `daemon-reload`, enables and restarts `ws4000@<user>` and polls
   `/manifest.json` for 60 seconds, then enables and restarts `weatherstar-kiosk@<user>`
   and checks it after 8 seconds. On a failure the last 40 journal lines are printed.

Hostname and timezone are applied before the services start, so nothing caches the old
values. No reboot is needed: the units are enabled for boot and started in place.

## Boot chain

```
multi-user.target
└─ weatherstar-kiosk@<user>          after, and wanting, ws4000@<user>
   └─ xinit ~/.xinitrc               Xorg on tty1 as a logged-in session
      ├─ matchbox-window-manager
      ├─ unclutter
      └─ chromium-browser --kiosk    http://127.0.0.1:$WS4KP_PORT/
                                      redirects to the WSQS_* parameters
ws4000@<user>
└─ bun index.mjs                     DIST=1, serves dist/ on 8080
```

## Decisions

**Template units.** `ws4000@.service` takes the user as the instance, which is what
lets one static file carry `User=` and `%h` paths. The installer writes only the wants
symlink; the unit itself is a symlink to the repo.

**One config, three readers.** `config` is read by systemd (`EnvironmentFile`), by
`xinitrc` (`. config`) and by the installer. The quoting rules that all three agree on
are in [config.md](config.md).

**A logged-in session for the kiosk.** `weatherstar-kiosk@.service` uses `PAMName=login`
(the `weston@.service` pattern), so Xorg runs as the user and gets DRM master from logind
without root, and `Restart=always` brings the browser back after a crash. The console
autologin plus `startx` chain it replaces does neither: a crashed browser leaves a shell
on screen.

**Proxy, not redirect, for the install URL.** `curl` without `-L` on a 302 pipes an
empty script to `sh`, exits 0, and does nothing. See
[install-url.md](install-url.md).

**Bun end to end.** One toolchain for the installer, the build and the server. ws4kp
documents a Node runtime, and serving under bun on a Pi 3 is not proven; the health
check after `restart` is what surfaces it, and `ExecStart` is one line to change.

**No dependency scripts.** `bun install --ignore-scripts` keeps the clone untouched.
Bun blocks dependency lifecycle scripts by default and points at `bun pm trust`, but
`@parcel/watcher` and `unrs-resolver` ship their native bindings as platform packages
(installed as optional dependencies), so the blocked scripts only ever build from
source. Trusting them would write `trustedDependencies` into ws4kp's `package.json`,
which every upstream release edits, and `--update` would stop pulling cleanly.

**Chromium flags** are the reference kiosk's flags minus `--enable-logging --v=1`, which
had written a 96 MB debug log to the SD card. Add them back with
`CHROMIUM_EXTRA_FLAGS` when debugging.

**Permalink keys** are the canonical ones from the app's Share tab (`speed`,
`customTextEnable`). Legacy aliases (`speed-select`, `customFeedEnable`) and the DOM id
`txtLocation` are dropped when an old `~/.xinitrc` is imported.

**Ubuntu is refused** because its `chromium-browser` package is a snap stub.

## Dry run

`--dry-run` routes every side effect through a runner that records instead of executing,
then prints the commands, the symlinks, the files and the config. Detection and geocoding
stay real, so a dry run on the Pi previews the actual migration. Off Debian the OS guard
is skipped, and where no display connector exists a simulated `HDMI-1` stands in so the
display prompts are exercised.

## Development

`bun run typecheck` checks the installer and the Worker. Alchemy, effect and TypeScript
are devDependencies; `bootstrap.sh` installs with `--production`, so a kiosk never
downloads them.
