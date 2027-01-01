import {
	type CodingAgentId,
	isCodingAgentId,
} from "renderer/routes/_authenticated/components/CodingAgentSetup";

/**
 * Only offer an install for a failed chat on this machine. The app and
 * host-service use the same binary resolver and minimum version.
 */
export function missingCodingAgent({
	agentId,
	failed,
	usable,
	hostUrl,
	localHostUrl,
}: {
	agentId: string | undefined;
	failed: boolean;
	/** Installed and new enough for chat; undefined until the lookup answers. */
	usable: boolean | undefined;
	hostUrl: string | null | undefined;
	localHostUrl: string | null | undefined;
}): CodingAgentId | null {
	if (!failed || usable !== false) return null;
	if (!localHostUrl || hostUrl !== localHostUrl) return null;
	return isCodingAgentId(agentId) ? agentId : null;
}
