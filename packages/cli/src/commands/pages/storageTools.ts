import { CLIError } from "@superset/cli-framework";
import {
	type PageStorageScope,
	parsePageStorageScope,
} from "@superset/shared/page-storage";
import { jwtForApiKey } from "../../lib/api-key-jwt";
import type { CliContext } from "../../lib/command";
import { env } from "../../lib/env";
import {
	type CliToolContext,
	createCliToolContext,
} from "../../lib/tool-context";

export async function userJwt(
	bearer: string,
	fetchImpl: typeof fetch = fetch,
): Promise<string> {
	if (bearer.split(".").length === 3) return bearer;
	if (!bearer.startsWith("sk_live_")) {
		throw new CLIError(
			"Reading page storage needs a signed-in user",
			"Run: paradev auth login, or pass --api-key",
		);
	}
	return jwtForApiKey(bearer, fetchImpl);
}

export function storageTools(ctx: CliContext): CliToolContext {
	return createCliToolContext(
		ctx,
		{ host: undefined, local: undefined },
		{
			realtime: async () => ({
				url: env.REALTIME_URL,
				jwt: await userJwt(ctx.bearer),
			}),
		},
	);
}

export function storageScope(value: string | undefined): PageStorageScope {
	const scope = parsePageStorageScope(value);
	if (!scope) {
		throw new CLIError(
			`Unknown scope "${value}"`,
			"Use slot, private, or shared",
		);
	}
	return scope;
}

export function parseStorageValue(json: string, flag: string): unknown {
	try {
		return JSON.parse(json);
	} catch {
		throw new CLIError(
			`${flag} takes JSON`,
			`For a string, quote it: ${flag} '"text"'`,
		);
	}
}
