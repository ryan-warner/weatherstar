# weatherstar

Turns a headless Debian or Raspberry Pi OS machine into a
[WeatherStar 4000+](https://github.com/netbymatt/ws4kp) kiosk: the forecast shows full
screen on the attached display from boot, and comes back on its own after a crash or a
power loss.

```sh
curl -fsSL https://weatherstar.ryanwarner.xyz | sh
```

The installer asks for a location and a few display settings, installs X and Chromium in
kiosk mode, builds ws4kp, and starts everything.

To see the prompts and the plan without changing anything, on any OS:

```sh
curl -fsSL https://weatherstar.ryanwarner.xyz | sh -s -- --dry-run
```

## Requirements

Debian 12 or Raspberry Pi OS, 64-bit, arm64 or amd64, run as the user that will own the
kiosk, with sudo. Ubuntu is not supported because its `chromium-browser` is a snap stub.

## Later

Settings live in `~/weatherstar/config`. Run the installer again to change them with
prompts, or edit the file and restart:

```sh
sudo systemctl restart ws4000@$USER weatherstar-kiosk@$USER
```

`bun install.ts --update` in that folder pulls, rebuilds and restarts ws4kp.

## Docs

- [How it works](docs/how-it-works.md): what an install does, and why it is built this way
- [Config](docs/config.md): the file format, every key, scripted installs
- [Install URL](docs/install-url.md): the Worker behind weatherstar.ryanwarner.xyz
