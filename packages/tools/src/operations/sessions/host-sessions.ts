import { z } from "zod";
import type { HostClient } from "../../context";
import { ToolError } from "../../errors";
import { hostIdInput } from "../shared-inputs";

export const workspaceSessionInput = {
	hostId: hostIdInput,
	workspaceId: z.string().uuid().describe("Workspace the chat session is in."),
};

export const sessionIdInput = z
	.string()
	.min(1)
	.describe(
		"Paradev chat session id, as returned by sessions_list or sessions_create.",
	);

export async function callSessions<T>(
	call: () => Promise<T>,
	command = "paradev sessions",
): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (
			error instanceof Error &&
			/No procedure found on path "?sessions\./.test(error.message)
		) {
			throw new ToolError(
				`This host is too old for \`${command}\` — update host-service`,
				"Update host-service or the Paradev desktop app on that host",
			);
		}
		throw error;
	}
}

/** Shows a chat session in a background desktop tab; false when no desktop on that host can. */
export async function openSessionTab(
	host: HostClient,
	workspaceId: string,
	sessionId: string,
): Promise<boolean> {
	try {
		await host.panes.newTab.mutate({ workspaceId, sessionId });
		return true;
	} catch (error) {
		const code = (error as { data?: { code?: string } } | null)?.data?.code;
		const message = error instanceof Error ? error.message : String(error);
		const expected =
			code === "PRECONDITION_FAILED" ||
			/No procedure found on path "?panes\./.test(message);
		if (!expected) {
			console.warn(
				`Could not open chat session ${sessionId} in a desktop tab: ${message}`,
			);
		}
		return false;
	}
}

export function desktopTabNote(opened: boolean): string {
	return opened
		? ", opened in a desktop tab"
		: ". No desktop tab was opened yet; the Paradev desktop app adds one when it shows this workspace";
}
