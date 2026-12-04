# Install URL

`https://weatherstar.ryanwarner.xyz` is a Cloudflare Worker (`weatherstar-install`) on a
custom domain in the `ryanwarner.xyz` zone. The stack lives in `www/`.

## Behavior

- `/` serves `bootstrap.sh` from `main` to `curl`, and the landing page to a browser
  (one that sends `Accept: text/html`). The page is a 1990s infomercial that lives in
  `www/page.ts`; workerd does not support text imports, so it is embedded as a template
  literal rather than kept as an `.html` file.
- Any other path serves the same path on `main`, so
  `https://weatherstar.ryanwarner.xyz/config.example` works too.
- The edge cache is five minutes and GitHub's raw cache is five minutes, so a push is
  live within about five minutes.

It proxies rather than redirects: `curl` without `-L` on a 302 pipes an empty script to
`sh`, which exits 0 and does nothing.

## Deploy

```sh
bun run plan
bun run deploy
```

This needs the Alchemy Cloudflare profile on the workstation (`bunx alchemy profile`).
Add `--yes` to `deploy` to skip the approval prompt. Alchemy and effect are pinned to the
same beta as the infra repo and are devDependencies, so a kiosk never installs them.

## Relation to the infra repo

The infra repo owns the zones and records no service claims; a service owns the record
that tracks its own endpoint. A Worker custom domain creates its DNS record and
certificate itself, so infra is not touched. The stack uses the same Cloudflare state
store as infra's Domains stack, so it can read the zone with a native reference later if
that is ever needed.
