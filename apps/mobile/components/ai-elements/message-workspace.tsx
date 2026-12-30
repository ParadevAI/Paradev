import { createContext, useContext } from "react";
import type { LinkRepo } from "@/hooks/useOpenLink";

/** What a reply's links and images need from the workspace it was written in. */
export interface MessageWorkspace {
	workspaceId: string;
	/** The replies are in a sheet, which a link has to close. */
	inSheet: boolean;
	/** Whether the replies are still the screen a tap was made on. */
	isFocused: () => boolean;
	/** Null until the host's project answers. */
	repo: LinkRepo | null;
	/** An image in the worktree as a URI an image view can open. Null until the host can be asked. */
	loadImage: ((url: string) => Promise<string>) | null;
	/** Whether a path names something on the host. Null until the host can be asked. */
	hasFile: ((path: string) => Promise<boolean>) | null;
}

const MessageWorkspaceContext = createContext<MessageWorkspace | null>(null);

export const MessageWorkspaceProvider = MessageWorkspaceContext.Provider;

export function useMessageWorkspace(): MessageWorkspace | null {
	return useContext(MessageWorkspaceContext);
}
