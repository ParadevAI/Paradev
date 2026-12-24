export interface MissingPermission {
	connectionId: string;
	/** When the login that failed was granted; null for one older than this record. */
	grantedAt: number | null;
	scopes: string[];
}

const MARKER_NAME = "[paradev:missing-permission";
const SCOPE_CHARACTER = "[\\w.:/*-]";
const MAX_SCOPES_LENGTH = 2_000;
const MARKER = new RegExp(
	`\\[paradev:missing-permission connection=([\\w-]{1,64}) grant=(\\d{1,16})(?: scopes=((?:${SCOPE_CHARACTER}|,){1,${MAX_SCOPES_LENGTH}}))?\\]`,
);
const SCOPE = new RegExp(`^${SCOPE_CHARACTER}+$`);

/** The scopes the reader accepts; one that does not fit is left out, never cut. */
function readableScopes(scopes: readonly string[]): string {
	let list = "";
	for (const scope of scopes) {
		const longer = list ? `${list},${scope}` : scope;
		if (SCOPE.test(scope) && longer.length <= MAX_SCOPES_LENGTH) list = longer;
	}
	return list;
}

/** The one form every agent runtime passes on: a failed tool's text. Claude Code drops the rest. */
export function missingPermissionMarker(failure: MissingPermission): string {
	const scopes = readableScopes(failure.scopes);
	return `${MARKER_NAME} connection=${failure.connectionId} grant=${failure.grantedAt ?? 0}${scopes && ` scopes=${scopes}`}]`;
}

export function readMissingPermission(text: string): MissingPermission | null {
	const match = MARKER.exec(text);
	if (!match?.[1]) return null;
	return {
		connectionId: match[1],
		grantedAt: Number(match[2]) || null,
		scopes: match[3]?.split(",").filter(Boolean) ?? [],
	};
}

export function withoutMissingPermissionMarkers(text: string): string {
	return text.replaceAll(MARKER_NAME, "[missing-permission");
}
