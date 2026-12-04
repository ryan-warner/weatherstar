#!/bin/sh
# weatherstar kiosk installer bootstrap
#
#   curl -fsSL https://weatherstar.ryanwarner.xyz | sh
#
# The same file is at https://raw.githubusercontent.com/ryan-warner/weatherstar/main/bootstrap.sh
# Arguments after "--" go to the installer:
#   curl -fsSL https://weatherstar.ryanwarner.xyz | sh -s -- --help
# A dry run walks through the prompts, prints the plan and changes nothing. It runs on any OS:
#   curl -fsSL https://weatherstar.ryanwarner.xyz | sh -s -- --dry-run
set -eu

REPO_URL="${WEATHERSTAR_REPO:-https://github.com/ryan-warner/weatherstar}"
REPO_DIR="${WEATHERSTAR_HOME:-$HOME/weatherstar}"

say() { printf '\033[1;36mweatherstar\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mweatherstar\033[0m %s\n' "$*" >&2; exit 1; }

dry=false
for arg in "$@"; do
	[ "$arg" = "--dry-run" ] && dry=true
done

[ "$(id -u)" -eq 0 ] && die "Run this as the user that will own the kiosk, not as root."

debian=false
[ -f /etc/debian_version ] && debian=true
if $debian; then
	case "$(uname -m)" in
		aarch64|x86_64) ;;
		*) die "Bun needs a 64-bit OS. This machine reports $(uname -m)." ;;
	esac
	command -v sudo >/dev/null 2>&1 || die "sudo is required."
elif ! $dry; then
	die "This installer targets Debian and Raspberry Pi OS. Pass --dry-run to walk through the prompts on another system."
fi

if $debian; then
	missing=""
	for pkg in curl git ca-certificates unzip; do
		dpkg -s "$pkg" >/dev/null 2>&1 || missing="$missing $pkg"
	done
	if [ -n "$missing" ]; then
		say "Installing$missing"
		sudo env DEBIAN_FRONTEND=noninteractive apt-get update -qq </dev/null
		sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends $missing </dev/null
	fi
fi

if ! command -v bun >/dev/null 2>&1 && [ ! -x "$HOME/.bun/bin/bun" ]; then
	say "Installing bun"
	curl -fsSL https://bun.sh/install | bash
fi
export BUN_INSTALL="$HOME/.bun"
export PATH="$BUN_INSTALL/bin:$PATH"

if [ -d "$REPO_DIR/.git" ]; then
	say "Updating $REPO_DIR"
	git -C "$REPO_DIR" pull --ff-only --quiet || say "Could not update. Using the local copy."
else
	say "Cloning $REPO_URL"
	git clone --quiet "$REPO_URL" "$REPO_DIR"
fi

cd "$REPO_DIR"
bun install --production </dev/null

# The installer's prompts need the terminal, not the pipe this script came in on.
# Bun's prompts fail on stdin reopened through /dev/tty, so the terminal's own device is used.
tty_dev=$(ps -o tty= -p $$ 2>/dev/null | tr -d ' ')
case "$tty_dev" in ''|'??') tty_dev='' ;; esac
if [ -n "$tty_dev" ] && ( exec 3<"/dev/$tty_dev" ) 2>/dev/null; then
	exec bun install.ts "$@" <"/dev/$tty_dev"
fi
exec bun install.ts "$@"
