import type { LocatedPath } from "@superset/shared/file-links";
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
	/** "pending" until the host is known, "failed" when it cannot be reached. */
	hostStatus: "pending" | "failed" | "ready";
	/** An image in the worktree as a URI an image view can open. */
	loadImage: (url: string) => Promise<string>;
	/** What a path names on the host. */
	locateFile: (path: string) => Promise<LocatedPath | null>;
}

const MessageWorkspaceContext = createContext<MessageWorkspace | null>(null);

export const MessageWorkspaceProvider = MessageWorkspaceContext.Provider;

export function useMessageWorkspace(): MessageWorkspace | null {
	return useContext(MessageWorkspaceContext);
}
