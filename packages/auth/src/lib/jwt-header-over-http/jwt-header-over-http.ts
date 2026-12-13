import type { BetterAuthPlugin } from "better-auth";

/**
 * Only an HTTP `/get-session` reaches a client that can read `set-auth-jwt`.
 * An in-process `auth.api.getSession` would mint a token nobody reads.
 */
export function jwtHeaderOverHttp<Plugin extends BetterAuthPlugin>(
	plugin: Plugin,
): Plugin {
	return {
		...plugin,
		hooks: {
			...plugin.hooks,
			after: plugin.hooks?.after?.map((hook) => ({
				...hook,
				matcher: (ctx) =>
					(ctx.path !== "/get-session" || Boolean(ctx.request)) &&
					hook.matcher(ctx),
			})),
		},
	};
}
