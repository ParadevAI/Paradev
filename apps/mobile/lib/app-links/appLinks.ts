import {
	ACCEPTED_PROTOCOL_SCHEMES,
	PROTOCOL_SCHEMES,
} from "@superset/shared/constants";
import { isOwnOriginTwin } from "@superset/shared/own-domains";
import { pageSlugFromUrl } from "@/lib/page-links";
import { workspaceIdFromUrl } from "@/lib/workspace-links";

export type AppLink = {
	/** The same place on the web, for a destination this app has no screen for. */
	webUrl: string;
} & (
	| { kind: "page"; slug: string }
	| { kind: "workspace"; workspaceId: string; sessionId?: string }
	| { kind: "web" }
);

const SCHEMES = [...ACCEPTED_PROTOCOL_SCHEMES, PROTOCOL_SCHEMES.DEV].join("|");
const DEEP_LINK = new RegExp(`^(?:${SCHEMES}):/+(.*)$`, "i");
const PLAIN_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** A workspace deep link written as plain text. It also runs as a native regex: no flags, no lookbehind. */
export const WORKSPACE_DEEP_LINK = new RegExp(
	`(?:${SCHEMES})://(?:v2-workspace|workspace)/[A-Za-z0-9_-]{1,128}(?:\\?sessionId=[A-Za-z0-9_-]{1,128})?`,
);

function webUrlOf(url: string, webUrl: string): string | null {
	try {
		const web = new URL(webUrl).origin;
		const deepLink = url.match(DEEP_LINK);
		if (!deepLink)
			return isOwnOriginTwin(new URL(url).origin, web) ? url : null;
		const path = `/${deepLink[1]}`
			.replace(/^\/(?:v2-)?workspaces?(?=\/)/, "/workspaces")
			.replace(/^\/settings\/environments(?=\/)/, "/environments")
			.replace(/^\/pages(?=\/)/, "/page");
		const target = new URL(path, webUrl);
		return target.origin === web ? target.toString() : null;
	} catch {
		return null;
	}
}

/** Reads a link to this product, on the web or as a desktop deep link. Null for any other link. */
export function appLinkFromUrl(url: string, webUrl: string): AppLink | null {
	const target = webUrlOf(url, webUrl);
	if (target === null) return null;
	const slug = pageSlugFromUrl(target, webUrl);
	if (slug !== null) return { kind: "page", slug, webUrl: target };
	const workspaceId = workspaceIdFromUrl(target, webUrl);
	if (workspaceId === null) return { kind: "web", webUrl: target };
	const sessionId = new URL(target).searchParams.get("sessionId");
	return {
		kind: "workspace",
		workspaceId,
		...(sessionId && PLAIN_ID.test(sessionId) ? { sessionId } : {}),
		webUrl: target,
	};
}
