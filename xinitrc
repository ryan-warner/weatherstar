#!/usr/bin/env sh
# The installer symlinks this file to ~/.xinitrc. Values come from config, which sits next to this file.

repo_dir=$(dirname "$(readlink -f "$0")")
. "$repo_dir/config"

xset -dpms
xset s off
xset s noblank

if [ -n "$X_OUTPUT" ] && [ -n "$X_MODE" ]; then
	xrandr --output "$X_OUTPUT" --mode "$X_MODE" || true
fi

matchbox-window-manager -use_titlebar no &
unclutter &

# xinit discards the client's output, so it goes to the journal instead.
chromium "http://127.0.0.1:${WS4KP_PORT:-8080}/" \
	--start-maximized \
	--start-fullscreen \
	--kiosk \
	--autoplay-policy=no-user-gesture-required \
	--noerrdialogs \
	--disable-translate \
	--no-first-run \
	--fast \
	--fast-start \
	--disable-infobars \
	--disable-features=TranslateUI \
	--disk-cache-dir=/dev/null \
	--overscroll-history-navigation=0 \
	--disable-pinch \
	--disable-gpu \
	--disable-dev-shm-usage \
	--no-sandbox \
	--force-device-scale-factor=1 \
	$CHROMIUM_EXTRA_FLAGS 2>&1 | logger -t weatherstar-kiosk
