import { command } from "../../../lib/command";

export default command({
	description:
		"Print the bearer token Claude Code and Codex send to Paradev's router",
	audience: "public",
	// An agent's key helper runs this, never a person.
	hidden: true,
	// A box holds no credential; its firewall adds one for the router host.
	sandbox: false,
	args: [],
	options: {},
	/**
	 * Claude reads this as `apiKeyHelper` and Codex as a model provider's
	 * `auth.command`: stdout is the token and nothing else, re-run before it
	 * expires.
	 */
	run: async ({ ctx }) => {
		if (!ctx.bearer)
			throw new Error("Not signed in. Run `superset auth login`.");
		return { data: { token: ctx.bearer }, message: ctx.bearer };
	},
});
