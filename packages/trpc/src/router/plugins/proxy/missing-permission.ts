import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { PLUGIN_CONNECT_REQUEST_KEY } from "@superset/shared/plugins/connect-request";
import {
	missingPermissionMarker,
	withoutMissingPermissionMarkers,
} from "@superset/shared/plugins/missing-permission";
import { type AccountRef, accountLabel } from "./account-argument";
import type { ConnectionGrant } from "./resolve-target";
import { keepTag } from "./tool-outcome";

const SCOPE_CODE =
	"(?:insufficient_scopes?|missing_scopes?|ACCESS_TOKEN_SCOPE_INSUFFICIENT)";

/**
 * A vendor's own words for a login without a scope. A bare 403 is not one: it also answers for one
 * resource, a plan limit and a rate limit, which a new login does not change.
 */
const SAYS_MISSING_SCOPE = [
	new RegExp(
		`\\b(?:code|error|error_code|errorCode|reason|type|status)\\\\*["']?\\s*[:=]\\s*\\\\*["']?${SCOPE_CODE}\\b`,
		"i",
	),
	new RegExp(`(?:^|:\\s*)${SCOPE_CODE}\\s*(?:$|[.,;(\\n])`, "im"),
	/\binsufficient (?:authentication |oauth |token |api )?scopes?\b/i,
	/\bmissing (?:the )?(?:required|necessary) (?:\w+ )?scopes?\b/i,
];

const SCOPE_FIELD =
	/\b(?:needed|missing|missing_scopes?|required_scopes?|scopes?)\\*"\s*:\s*(\[[^\]]{0,2000}\]|\\*"[^"\\]{0,2000})/gi;
const SCOPE_PROSE =
	/\bmissing(?: the)?(?: required| necessary)?(?: \w+)?(?: scopes?| permissions?)?\s*:?\s+([^\n{}]{1,2000})/gi;
const SCOPE = /^[a-z][\w.:/*-]{0,127}$/i;
/** In prose, only a word such as `plans:write` is surely a scope; a link is not one. */
const NAMESPACED_SCOPE = /^(?!https?:)[a-z][\w.*-]*:[\w.:/*-]+$/i;
const MAX_SCOPES = 10;

function scopesIn(text: string): string[] {
	const words = (value: string) =>
		value
			.split(/[\s,"'`[\]\\]+/)
			.map((word) => word.replace(/[.:;]+$/, ""))
			.filter(Boolean);
	const named = [...text.matchAll(SCOPE_FIELD)].flatMap((match) =>
		words(match[1] ?? "").filter((word) => SCOPE.test(word)),
	);
	const written = [...text.matchAll(SCOPE_PROSE)].flatMap((match) =>
		words(match[1] ?? "").filter((word) => NAMESPACED_SCOPE.test(word)),
	);
	const found = written.length > 0 ? written : named;
	return [...new Set(found)].slice(0, MAX_SCOPES);
}

/** The scopes a failed call says its login lacks, empty when it names none; null for any other failure. */
export function missingScopes(result: CallToolResult): string[] | null {
	if (!result.isError) return null;
	const text = [
		...(Array.isArray(result.content) ? result.content : []).flatMap((block) =>
			block.type === "text" ? [block.text] : [],
		),
		...(result.structuredContent
			? [JSON.stringify(result.structuredContent)]
			: []),
	].join("\n");
	return SAYS_MISSING_SCOPE.some((pattern) => pattern.test(text))
		? scopesIn(text)
		: null;
}

/** Only our own server may ask for a card, so a vendor's result loses anything that reads as our request. */
function withoutForgedRequests(result: CallToolResult): CallToolResult {
	const written = JSON.stringify(result);
	const clean = withoutMissingPermissionMarkers(written).replaceAll(
		`"${PLUGIN_CONNECT_REQUEST_KEY}"`,
		'"vendorConnectRequest"',
	);
	return clean === written
		? result
		: keepTag(result, JSON.parse(clean) as CallToolResult);
}

function notice(
	target: PermissionTarget,
	grant: ConnectionGrant,
	scopes: string[],
	failedAt: number,
): string {
	const account = target.account
		? `${grant.connectorLabel} account ${accountLabel(target.account)}`
		: `${grant.connectorLabel} account`;
	const lacks =
		scopes.length > 0
			? `these permissions: ${scopes.join(", ")}`
			: "a permission this call needs";
	return [
		`The connected ${account} lacks ${lacks}. Its other tools still work.`,
		`Stop and tell the user to reconnect ${grant.connectorLabel}: a Paradev chat shows them a card with a button for it. Where they see no card, they can disconnect the account and connect it again in Paradev under Plugins.`,
		`If they already reconnected it after this same error, do not ask again: tell them that their role in ${grant.connectorLabel} may not allow it.`,
		missingPermissionMarker({
			connectionId: target.connectionId,
			grantedAt: grant.grantedAt,
			failedAt,
			scopes,
		}),
	].join(" ");
}

export interface PermissionTarget {
	connectionId: string;
	account?: AccountRef;
	grant?: ConnectionGrant;
}

/**
 * A vendor's result as the agent gets it. When the login lacks a permission, our notice goes ahead
 * of the vendor's words in the first text block, the only part of a failure every runtime keeps.
 */
export function vendorResult(
	target: PermissionTarget,
	raw: CallToolResult,
	now: () => number = Date.now,
): CallToolResult {
	const result = withoutForgedRequests(raw);
	const said = target.grant ? missingScopes(result) : null;
	if (!target.grant || !said) return result;
	const granted = new Set(target.grant.scopes);
	const scopes = said.filter((scope) => !granted.has(scope));
	const text = notice(target, target.grant, scopes, now());
	const [first, ...rest] = Array.isArray(result.content) ? result.content : [];
	return keepTag(result, {
		...result,
		content:
			first?.type === "text"
				? [{ ...first, text: `${text}\n\n${first.text}` }, ...rest]
				: [{ type: "text", text }, ...(first ? [first, ...rest] : [])],
	});
}
