import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

export class InstallSite extends Alchemy.Stack<
	InstallSite,
	{
		url: string;
	},
	"prod"
>()("InstallSite") {}

export default InstallSite.make(
	{
		providers: Cloudflare.providers(),
		state: Cloudflare.state(),
	},
	Effect.gen(function* () {
		const site = yield* Cloudflare.Worker("InstallSite", {
			name: "weatherstar-install",
			main: "./worker.ts",
			domain: "weatherstar.ryanwarner.xyz",
		});

		return {
			url: site.url.as<string>(),
		};
	}),
);
