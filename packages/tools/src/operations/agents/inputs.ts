import { z } from "zod";
import { ToolError } from "../../errors";

export const agentWorkspaceInput = z
	.string()
	.uuid()
	.describe("Workspace UUID the agent runs in.");

export const agentTerminalInput = z
	.string()
	.min(1)
	.describe(
		"Terminal id the agent runs in: the `sessionId` agents_create returned for a terminal. For a chat, use agents_wait with `sessionId`, or sessions_read.",
	);

export const launchModeInput = z
	.string()
	.min(1)
	.optional()
	.describe(
		"Permission mode the chat starts in, by the agent's own mode id (e.g. `bypassPermissions` or `default` for claude). agents_list shows each agent's modes; an unknown one fails with the valid ids. Omit to use the agent's default. Fails when the launch opens as a terminal that takes no mode.",
	);

interface OfferedModes {
	label: string;
	surface: "chat" | "terminal";
	modes: { id: string }[];
}

/** An older server drops a mode it does not know, so its missing procedure must stop the call. */
export async function callModes<T>(
	server: "host" | "api",
	call: () => Promise<T>,
): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (!lacksModes(error)) throw error;
		throw server === "host"
			? new ToolError(
					"This host is too old to list or set agent modes — update host-service",
					"Update host-service or the Paradev desktop app on that host, or drop the mode",
				)
			: new ToolError(
					"The Paradev API is too old to list or set agent modes",
					"Drop the mode, or try again after the API is updated",
				);
	}
}

export function lacksModes(error: unknown): boolean {
	return (
		error instanceof Error &&
		/No procedure found on path "?(agents\.(modes|sessionModes)|sessions\.setMode|cloudWorkspace\.agentModes)\b/.test(
			error.message,
		)
	);
}

function unknownMode(mode: string, { label, modes }: OfferedModes): ToolError {
	return new ToolError(
		`Unknown mode "${mode}" for ${label}`,
		`Choose one of: ${modes.map((option) => option.id).join(", ")}`,
	);
}

/** For a launch that always took a mode: refuses only one that the host knows to be wrong. */
export async function refuseUnknownMode(
	mode: string,
	readOffered: () => Promise<OfferedModes[]>,
): Promise<void> {
	const [offered] = await readOffered().catch((error: unknown) => {
		if (lacksModes(error)) return [];
		throw error;
	});
	if (
		offered?.modes.length &&
		!offered.modes.some((option) => option.id === mode)
	)
		throw unknownMode(mode, offered);
}

export async function requireLaunchMode(
	server: "host" | "api",
	mode: string,
	readOffered: () => Promise<OfferedModes[]>,
): Promise<void> {
	const [offered] = await callModes(server, readOffered);
	if (!offered || offered.modes.some((option) => option.id === mode)) return;
	if (offered.modes.length > 0) throw unknownMode(mode, offered);
	throw offered.surface === "terminal"
		? new ToolError(
				`${offered.label} opens as a terminal here, and its terminal takes no mode`,
				"Turn on chat in the user's settings, or start a chat in an existing workspace with sessions_create (`paradev sessions create --mode`), or drop the mode",
			)
		: new ToolError(
				`${offered.label} lists no modes to start a chat in`,
				"Drop the mode",
			);
}
