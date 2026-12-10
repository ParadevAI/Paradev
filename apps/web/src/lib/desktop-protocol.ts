import {
	LINK_PROTOCOL_SCHEME,
	PROTOCOL_SCHEMES,
} from "@superset/shared/constants";

/**
 * The desktop registers `paradev` and `superset` (release), `superset-dev`, or
 * `superset-<workspace>` for a dev instance. Pages paste the scheme straight
 * into a deep link (sign-in adds a session token), so anything else would send
 * the user, or the token, to an attacker's URL.
 * Mirrors the allowlist in apps/api `auth/desktop/connect`.
 */
const DESKTOP_PROTOCOL = new RegExp(
	`^(?:${LINK_PROTOCOL_SCHEME}|${PROTOCOL_SCHEMES.PROD}(?:-[a-z0-9][a-z0-9-]*)?)$`,
	"i",
);

export function isDesktopProtocol(protocol: string): boolean {
	return DESKTOP_PROTOCOL.test(protocol);
}

export function desktopCheckoutReturnUrl({
	protocol,
	organizationId,
	planId,
}: {
	protocol?: string;
	organizationId?: string;
	planId?: string;
}): string | null {
	if (!protocol || !isDesktopProtocol(protocol)) return null;
	const search = new URLSearchParams({ checkout: "success" });
	if (organizationId) search.set("organization", organizationId);
	if (planId) search.set("plan", planId);
	return `${protocol}://settings/billing?${search}`;
}

export function desktopCheckoutCancelUrl(
	protocol: string | undefined,
): string | null {
	if (!protocol || !isDesktopProtocol(protocol)) return null;
	return `${protocol}://settings/billing`;
}
