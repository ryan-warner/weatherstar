# Config

`~/weatherstar/config` is created from `config.example`, which documents every key with
its options. Change it by running the installer again (prompts keep the current values)
or by editing the file and restarting both units:

```sh
sudo systemctl restart ws4000@$USER weatherstar-kiosk@$USER
```

## Format

`KEY=value` with `#` comments, chosen because the same file is read three ways: by
systemd as an `EnvironmentFile`, by `xinitrc` with `. config`, and by the installer.

The installer writes values so that all three readers agree:

- bare when the value is only `A-Za-z0-9@._+:,={}()[]-`
- single quotes otherwise, which are literal for all three
- double quotes when the value has an apostrophe, with `"` and `\` escaped
- a value with both `'` and `$` is rejected; no quoting satisfies all three readers

## Keys

`WSQS_*` keys become the app's URL parameters: the prefix is dropped and each underscore
becomes a dash, so `WSQS_future_radar` is `future-radar=true`. They match the permalink
from the app's Share tab, which can be pasted in directly, and a new upstream option
needs no installer change.

`WSQS_latLon` is used as it is. `WSQS_latLonQuery` is only the label in the location
box; the installer writes it as `City, ST` from the NWS point, the same form the app
produces when it resolves a point itself.

Six keys are the installer's own:

| Key | Meaning |
|---|---|
| `X_OUTPUT`, `X_MODE` | output and mode passed to `xrandr`; empty lets X choose |
| `WS4KP_PORT` | the server port; upstream's own variable |
| `HOSTNAME`, `TIMEZONE` | applied to the machine on install; empty keeps what it has |
| `CHROMIUM_EXTRA_FLAGS` | appended to the Chromium flags in `xinitrc` |

## Scripted installs

`--config FILE` starts from a file; with `--yes` there are no prompts and the values are
written to `~/weatherstar/config`, which is the path the server unit reads. Combined
with `--dry-run` it prints the plan and changes nothing.
