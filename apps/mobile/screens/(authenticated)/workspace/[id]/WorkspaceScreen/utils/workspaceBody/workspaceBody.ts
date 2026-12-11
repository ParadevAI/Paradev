export type WorkspaceBody =
	| "incompatible"
	| "launch"
	| "chat"
	| "stored-chat"
	| "pending"
	| "terminal"
	| "other";

/** What fills the screen; the terminal's banner and key row belong to "terminal" only. */
export function workspaceBody(shown: {
	incompatible: boolean;
	launch: boolean;
	chat: boolean;
	storedChat: boolean;
	pending: boolean;
	terminal: boolean;
}): WorkspaceBody {
	if (shown.incompatible) return "incompatible";
	if (shown.launch) return "launch";
	if (shown.chat) return "chat";
	if (shown.storedChat) return "stored-chat";
	if (shown.pending) return "pending";
	if (shown.terminal) return "terminal";
	return "other";
}
