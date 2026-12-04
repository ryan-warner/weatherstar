const ORIGIN = "https://raw.githubusercontent.com/ryan-warner/weatherstar/main";

const PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>weatherstar</title>
<body style="font: 16px/1.5 system-ui, sans-serif; max-width: 40rem; margin: 4rem auto; padding: 0 1rem">
<h1>weatherstar</h1>
<p>Interactive installer that turns a headless Debian or Raspberry Pi OS machine into a
<a href="https://github.com/netbymatt/ws4kp">WeatherStar 4000+</a> kiosk.</p>
<pre style="background: #f3f4f6; padding: 1rem; border-radius: .5rem"><code>curl -fsSL https://weatherstar.ryanwarner.xyz | sh</code></pre>
<p><a href="https://github.com/ryan-warner/weatherstar">Source and docs</a></p>
`;

type CachedFetchInit = RequestInit & { cf?: { cacheEverything?: boolean; cacheTtl?: number } };

export default {
	async fetch(request: Request): Promise<Response> {
		if (request.method !== "GET" && request.method !== "HEAD") {
			return new Response("Method not allowed", { status: 405 });
		}
		const url = new URL(request.url);
		if (url.pathname === "/" && request.headers.get("accept")?.includes("text/html")) {
			return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
		}
		const path = url.pathname === "/" ? "/bootstrap.sh" : url.pathname;
		const init: CachedFetchInit = { cf: { cacheEverything: true, cacheTtl: 300 } };
		const upstream = await fetch(`${ORIGIN}${path}`, init);
		const response = new Response(upstream.body, upstream);
		response.headers.set("cache-control", "max-age=300");
		return response;
	},
};
