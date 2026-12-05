# How it works

When a `config` already exists, the installer asks first whether to reuse it as it is
or to go through the settings again. A reuse installs with the saved values, hostname
and timezone included, without any other prompt.

## What an install does

1. Installs X, Chromium, matchbox and unclutter with `--no-install-recommends`:
   `xserver-xorg-core xserver-xorg-video-all xserver-xorg-input-all xinit xauth
   x11-xserver-utils chromium unclutter matchbox-window-manager fonts-dejavu-core`.
   `fonts-dejavu-core` is there so text renders on a minimal image. The command is
   `chromium`: Debian 13 dropped the `chromium-browser` name that Debian 12 also had.
2. Installs the Node release pinned in `.node-version` to `~/.local/node`, from the
   nodejs.org tarball. The server unit calls that path.
3. Clones ws4kp (`--depth 1`) to `~/ws4kp`, then `npm ci --ignore-scripts` and
   `npm run build`. The build is skipped while `dist/index.html` exists, unless `--rebuild`
   is passed or the re-run prompt asks for it.
4. Writes `config` next to the installer. See [config.md](config.md).
5. Symlinks `xinitrc` to `~/.xinitrc` and both units into `/etc/systemd/system`. An
   existing regular `~/.xinitrc` is moved to `~/.xinitrc.bak`.
6. Sets `multi-user.target` as the default and disables any display manager with
   `--now`. The System step asks first, because stopping it closes a desktop session.
7. Applies hostname and timezone, then moves aside what would conflict with the kiosk:
   the getty autologin drop-in and an old `ws4000.service` go to `.bak`, and a running
   Xorg of the same user is stopped.
8. Writes the wants symlinks for both units, runs `daemon-reload`, restarts
   `ws4000@<user>` and polls `/manifest.json` for 60 seconds, then restarts
   `weatherstar-kiosk@<user>` and checks it after 8 seconds. On a failure the last 40
   journal lines are printed.

No reboot is needed: the units are enabled for boot and started in place.

## Boot chain

```
multi-user.target
└─ weatherstar-kiosk@<user>          after, and wanting, ws4000@<user>
   └─ xinit ~/.xinitrc               Xorg on tty1 as a logged-in session
      ├─ matchbox-window-manager
      ├─ unclutter
      └─ chromium --kiosk             http://127.0.0.1:$WS4KP_PORT/
                                      redirects to the WSQS_* parameters
ws4000@<user>
└─ node index.mjs                    DIST=1, serves dist/ on 8080
```

## Decisions

**Template units.** `ws4000@.service` takes the user as the instance, which is what
lets one static file carry `User=`. The installer writes only the wants symlinks; the
unit itself is a symlink to the repo. Two things systemd does not do for such a unit:
`%h` is the home of the user running systemd (`/root`), never the `User=`, so the units
use `~` and `$HOME` instead; and `systemctl enable` on an instance whose template lives
outside the unit path links the instance into `/etc/systemd/system`, so the installer
writes the wants symlinks itself and removes any such link.

**One config, three readers.** `config` is read by systemd (`EnvironmentFile`), by
`xinitrc` (`. config`) and by the installer. The quoting rules that all three agree on
are in [config.md](config.md).

**A logged-in session for the kiosk.** `weatherstar-kiosk@.service` uses `PAMName=login`
(the `weston@.service` pattern), so Xorg runs as the user and gets DRM master from logind
without root, and `Restart=always` brings the browser back after a crash. The console
autologin plus `startx` chain it replaces does neither: a crashed browser leaves a shell
on screen.

**Node end to end, npm for packages.** ws4kp's build is gulp, and gulp's task runner
never completes a promise-returning task under Bun, on any Bun version tried. Bun hides
this when a `node` is on PATH, because `bunx` runs a `node`-shebang bin with Node; on a
clean machine gulp runs under Bun and the build fails at the first task. So Node is
required for the build, and it is also what upstream documents and what the server has
run on in practice. npm ships with it and uses the lockfile upstream commits; pnpm would
be a second tool to install with no gain here.

**No dependency scripts.** `npm ci --ignore-scripts` keeps the install to prebuilt
packages. `@parcel/watcher` and `unrs-resolver` ship their native bindings as platform
packages, which npm installs as optional dependencies, so the skipped scripts only ever
build from source.

**Proxy, not redirect, for the install URL.** `curl` without `-L` on a 302 pipes an
empty script to `sh`, exits 0, and does nothing. See
[install-url.md](install-url.md).

**Chromium flags** are the reference kiosk's flags minus `--enable-logging --v=1`, which
had written a 96 MB debug log to the SD card. Add them back with
`CHROMIUM_EXTRA_FLAGS` when debugging.

**Permalink keys** are the canonical ones from the app's Share tab (`speed`,
`customTextEnable`). Legacy aliases (`speed-select`, `customFeedEnable`) and the DOM id
`txtLocation` are dropped when an old `~/.xinitrc` is imported.

**Ubuntu is refused** because its `chromium` package is a snap stub.

**Client output goes to the journal.** xinit discards whatever the client writes, so a
failing browser exits silently and xinit reports success. `xinitrc` pipes Chromium's
output to `logger`, under the tag `weatherstar-kiosk`.

## Dry run

`--dry-run` routes every side effect through a runner that records instead of executing,
then prints the commands, the symlinks, the files and the config. Detection and geocoding
stay real, so a dry run on the Pi previews the actual migration. Off Debian the OS guard
is skipped, and where no display connector exists a simulated `HDMI-1` stands in so the
display prompts are exercised.

## Development

`npm run typecheck` checks the installer and the Worker. `npm test` runs the real
`apply()` against stub commands that record every command line, so the real runner is
exercised without root or a Debian machine; a dry run alone does not cover it. The
installer runs on Node 22.18 or later, which strips types by default; relative imports
carry `.ts` extensions because Node does not resolve them otherwise. `bootstrap.sh`
installs the installer's dependencies with `--omit=dev`, so a kiosk never downloads
Alchemy, effect or TypeScript.
