import { useOpenLink } from "@/hooks/useOpenLink";
import { useMessageWorkspace } from "./message-workspace";
import { openMessageLink } from "./open-message-link";

/** Opens a link of a message in the workspace that the message is in. */
export function useOpenMessageLink(): (url: string) => void {
	const workspace = useMessageWorkspace();
	const openLink = useOpenLink({
		workspaceId: workspace?.workspaceId,
		repo: workspace?.repo ?? null,
		inSheet: workspace?.inSheet,
	});
	return (url) => void openMessageLink(url, { workspace, openLink });
}
