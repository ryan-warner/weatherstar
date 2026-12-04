import PAGE from "./page.ts";

const ORIGIN = "https://raw.githubusercontent.com/ryan-warner/weatherstar/main";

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
