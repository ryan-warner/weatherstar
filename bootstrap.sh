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
		*) die "Node needs a 64-bit OS. This machine reports $(uname -m)." ;;
	esac
	command -v sudo >/dev/null 2>&1 || die "sudo is required."
elif ! $dry; then
	die "This installer targets Debian and Raspberry Pi OS. Pass --dry-run to walk through the prompts on another system."
fi

if $debian; then
	missing=""
	for pkg in curl git ca-certificates; do
		dpkg -s "$pkg" >/dev/null 2>&1 || missing="$missing $pkg"
	done
	if [ -n "$missing" ]; then
		say "Installing$missing"
		sudo env DEBIAN_FRONTEND=noninteractive apt-get update -qq </dev/null
		sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends $missing </dev/null
	fi
fi

if [ -d "$REPO_DIR/.git" ]; then
	say "Updating $REPO_DIR"
	git -C "$REPO_DIR" pull --ff-only --quiet || say "Could not update. Using the local copy."
else
	say "Cloning $REPO_URL"
	git clone --quiet "$REPO_URL" "$REPO_DIR"
fi
cd "$REPO_DIR"

# A dry run on another system runs on any Node on PATH. Elsewhere the installer runs on the
# Node it pins, so that version is put in place first.
node_version=$(cat .node-version)
node_dir="$HOME/.local/node"
if ! $dry || ! command -v node >/dev/null 2>&1; then
	if [ "$("$node_dir/bin/node" --version 2>/dev/null)" != "v$node_version" ]; then
		say "Installing Node $node_version"
		arch=x64
		[ "$(uname -m)" = aarch64 ] && arch=arm64
		rm -rf "$node_dir"
		mkdir -p "$node_dir"
		curl -fsSL "https://nodejs.org/dist/v$node_version/node-v$node_version-linux-$arch.tar.gz" | tar -xz -C "$node_dir" --strip-components=1
		"$node_dir/bin/node" --version >/dev/null 2>&1 || die "Node did not install."
	fi
fi
if [ -x "$node_dir/bin/node" ]; then
	PATH="$node_dir/bin:$PATH"
	export PATH
fi
npm install --omit=dev </dev/null

# The installer's prompts need the terminal, not the pipe this script came in on.
tty_dev=$(ps -o tty= -p $$ 2>/dev/null | tr -d ' ')
case "$tty_dev" in ''|'??') tty_dev='' ;; esac
if [ -n "$tty_dev" ] && ( exec 3<"/dev/$tty_dev" ) 2>/dev/null; then
	exec node install.ts "$@" <"/dev/$tty_dev"
fi
exec node install.ts "$@"
