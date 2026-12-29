import { DEFAULT_MARKETPLACE } from "@superset/shared/plugins";
import { isTrueSearchParam } from "renderer/routes/_authenticated/_dashboard/utils/isTrueSearchParam";

export type PluginDetailSearch = {
	marketplace?: string;
	connect?: boolean;
	connected?: string;
	error?: string;
	owner?: string;
};

const text = (value: unknown) =>
	typeof value === "string" ? value : undefined;

export function pluginDetailSearch(
	search: Record<string, unknown>,
): PluginDetailSearch {
	const connected = text(search.connected);
	const error = text(search.error);
	const isSignInReturn = connected !== undefined || error !== undefined;
	return {
		marketplace:
			text(search.marketplace) ??
			(isSignInReturn ? DEFAULT_MARKETPLACE : undefined),
		connect: isTrueSearchParam(search.connect) ? true : undefined,
		connected,
		error,
		owner: text(search.owner),
	};
}
