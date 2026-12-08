import { jwtForApiKey } from "../../../lib/api-key-jwt";
import { command } from "../../../lib/command";

export default command({
	description:
		"Print the bearer token Claude Code and Codex send to Paradev's router",
	audience: "public",
	hidden: true,
	// A box holds no credential; its firewall adds one for the router host.
	sandbox: false,
	args: [],
	options: {},
	run: async ({ ctx }) => {
		if (!ctx.bearer)
			throw new Error("Not signed in. Run `superset auth login`.");
		// Key helpers read all of stdout as the token, even in agent JSON mode.
		return { raw: await jwtForApiKey(ctx.bearer) };
	},
});
