import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { PLUGIN_CONNECT_REQUEST_KEY } from "@superset/shared/plugins/connect-request";
import {
	missingPermissionMarker,
	withoutMissingPermissionMarkers,
} from "@superset/shared/plugins/missing-permission";
import { type AccountRef, accountLabel } from "./account-argument";
import type { ConnectionGrant } from "./resolve-target";
import { keepTag, withoutUntrustedErrorTag } from "./tool-outcome";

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
	/\bnot (?:been )?granted the (?:required|necessary) (?:\w+ )?scopes?\b/i,
];

const FAILURE_KEY =
	"(?:errors?|error_?(?:code|description|message|type)|messages?|msg|details?|extensions|reason|code|type|status)";
const SCOPE_KEY = "(?:needed|missing|missing_scopes?|required_scopes?|scopes?)";
const IS_FAILURE_KEY = new RegExp(`^${FAILURE_KEY}$`, "i");
const IS_SCOPE_KEY = new RegExp(`^${SCOPE_KEY}$`, "i");
const AFTER_OWN_KEY = new RegExp(
	`\\b(?:${FAILURE_KEY}|${SCOPE_KEY})["']?\\s*[:=]\\s*$`,
	"i",
);
const QUOTED = /"[^"\n]*"|`[^`\n]*`|(?<!\w)'[^'\n]*'(?!\w)/g;
const QUOTED_KEY = /^.[\w.-]{1,40}.$/;
const SCOPE = /^[a-z][\w.:/*-]{0,127}$/i;
/** A vendor says why a call failed near the start, and a body of any size must not hold up the API. */
const MAX_TEXT = 10_000;
const MAX_DEPTH = 20;

function jsonIn(
	text: string,
): { before: string; value: unknown; after: string } | null {
	const start = text.indexOf("{");
	const end = text.lastIndexOf("}");
	if (start === -1 || end < start) return null;
	try {
		return {
			before: text.slice(0, start),
			value: JSON.parse(text.slice(start, end + 1)),
			after: text.slice(end + 1),
		};
	} catch {
		return null;
	}
}

/** Only the top level and what is under a key that describes the failure: the rest can repeat the call. */
function ownJson(value: unknown, key: string, depth = 0): string[] {
	if (depth > MAX_DEPTH) return [];
	const described = IS_FAILURE_KEY.test(key);
	if (IS_SCOPE_KEY.test(key)) return [`"${key}": ${JSON.stringify(value)}`];
	if (typeof value === "string")
		return described ? [`${key}: ${ownWords(value)}`] : [];
	if (Array.isArray(value))
		return value.flatMap((each) => ownJson(each, key, depth + 1));
	if (value && typeof value === "object" && (described || key === ""))
		return Object.entries(value).flatMap(([name, each]) =>
			ownJson(each, name, depth + 1),
		);
	return [];
}

function ownProse(text: string): string {
	const flat = text.replace(/(?<!\\)\\+(["'])/g, "$1");
	return flat.replace(QUOTED, (span: string, at: number) => {
		const isKey =
			QUOTED_KEY.test(span) && /^\s*[:=]/.test(flat.slice(at + span.length));
		const isOwnValue = AFTER_OWN_KEY.test(flat.slice(Math.max(0, at - 40), at));
		const isName = SCOPE.test(span.slice(1, -1));
		return isKey || isOwnValue || isName ? span : `${span[0]}${span.at(-1)}`;
	});
}

/**
 * A vendor's text without what it repeats from the call. A query, a title or an input can hold the
 * same words as a missing scope: a quoted phrase, or JSON under a key that does not describe the failure.
 */
function ownWords(full: string): string {
	const text = full.slice(0, MAX_TEXT);
	const json = jsonIn(text);
	if (!json) return ownProse(text);
	return [
		ownProse(json.before),
		...ownJson(json.value, ""),
		ownProse(json.after),
	].join("\n");
}

const SCOPE_FIELD = new RegExp(
	`\\b${SCOPE_KEY}\\\\*"\\s*:\\s*(\\[[^\\]]{0,2000}\\]|\\\\*"[^"\\\\]{0,2000})`,
	"gi",
);
/** GitHub lists the scopes of which the token needs one, so the first is enough to name. */
const ONE_OF_SCOPES =
	/\bone of the following scopes?\s*:\s*\[([^\],]{0,200})/gi;
const SCOPE_PROSE =
	/\bmissing(?: the)?(?: required| necessary)?(?: \w+)?(?: scopes?| permissions?)?(?:\s*:)?\s+([^\n{}]{1,2000})/gi;
/** In prose, only a word such as `plans:write` is surely a scope; a link is not one. */
const NAMESPACED_SCOPE = /^(?!https?:)[a-z][\w.*-]*:[\w.:/*-]+$/i;
const MAX_SCOPES = 10;

function scopesIn(text: string): string[] {
	const words = (value: string) =>
		value
			.split(/[\s,"'`[\]\\]+/)
			.map((word) => word.replace(/[.:;]+$/, ""))
			.filter(Boolean);
	const named = [SCOPE_FIELD, ONE_OF_SCOPES].flatMap((pattern) =>
		[...text.matchAll(pattern)].flatMap((match) =>
			words(match[1] ?? "").filter((word) => SCOPE.test(word)),
		),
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
	const texts = (Array.isArray(result.content) ? result.content : []).flatMap(
		(block) => (block.type === "text" ? [block.text] : []),
	);
	const own = [
		...texts.map(ownWords),
		...ownJson(result.structuredContent, ""),
	].join("\n");
	return SAYS_MISSING_SCOPE.some((pattern) => pattern.test(own))
		? scopesIn(own)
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
		`If they already reconnected it after this same error, do not ask again: tell them that the permission was not granted at sign-in, or their role in ${grant.connectorLabel} does not allow it.`,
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
	const result = withoutForgedRequests(withoutUntrustedErrorTag(raw));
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
