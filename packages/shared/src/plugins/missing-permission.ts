export interface MissingPermission {
	connectionId: string;
	/** When the login that failed was granted; null for one older than this record. */
	grantedAt: number | null;
	scopes: string[];
}

const MARKER_NAME = "[paradev:missing-permission";
const MARKER =
	/\[paradev:missing-permission connection=([\w-]{1,64}) grant=(\d{1,16})(?: scopes=([\w.:/*,-]{1,2000}))?\]/;

/** The one form every agent runtime passes on: a failed tool's text. Claude Code drops the rest. */
export function missingPermissionMarker(failure: MissingPermission): string {
	const scopes =
		failure.scopes.length > 0 ? ` scopes=${failure.scopes.join(",")}` : "";
	return `${MARKER_NAME} connection=${failure.connectionId} grant=${failure.grantedAt ?? 0}${scopes}]`;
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
