import { withWebAddress } from "@/lib/file-links";
import type { MessageWorkspace } from "./message-workspace";

/**
 * Opens a tapped link. A second tap, or an answer from the host after the user
 * left the chat, must not open anything over the screen that is now shown.
 */
export async function openMessageLink(
	url: string,
	{
		workspace,
		openLink,
	}: {
		workspace: Pick<
			MessageWorkspace,
			"hostStatus" | "isFocused" | "locateFile"
		> | null;
		openLink: (url: string) => void;
	},
): Promise<void> {
	const target = await withWebAddress(
		url,
		workspace?.hostStatus === "ready" ? workspace.locateFile : null,
	);
	if (!workspace || workspace.isFocused()) openLink(target);
}
