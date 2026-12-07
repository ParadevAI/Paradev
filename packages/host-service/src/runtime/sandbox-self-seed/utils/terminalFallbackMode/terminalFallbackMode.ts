import { acpStartModes } from "@superset/chat/core";

/**
 * The mode a chat launch keeps when it falls back to a terminal. Terminal
 * presets have no permission modes and skip approvals, so only a full-access
 * mode can drop. A narrower mode throws instead of running with more access
 * than was chosen.
 */
export function terminalFallbackMode(
	agent: string,
	mode: string | undefined,
): undefined {
	if (!mode) return undefined;
	const chosen = acpStartModes(agent)?.modes.find(({ id }) => id === mode);
	if (chosen?.fullAccess) return undefined;
	throw new Error(
		`${agent} chat mode "${mode}" has no terminal equivalent, and the chat harness is not live`,
	);
}
