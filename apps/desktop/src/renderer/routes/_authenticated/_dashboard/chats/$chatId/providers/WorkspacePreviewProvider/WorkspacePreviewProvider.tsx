import { createContext, useContext } from "react";

export interface ThreadTarget {
	chatId: string;
	threadId: string;
}

/** Opens something a message links to beside the thread. */
export interface Preview {
	openWorkspace: (workspaceId: string) => void;
	openPage: (slug: string) => void;
	/** Opens a thread's tab, in this chat or another; absent while the server has no threads. */
	openThread?: (target: ThreadTarget) => void;
	/** Shows the list of this chat's threads; absent like `openThread`. */
	openThreadList?: () => void;
}

const PreviewContext = createContext<Preview | null>(null);

export const WorkspacePreviewProvider = PreviewContext.Provider;

/** Null where there is no place to preview: a link then opens its target whole. */
export const usePreview = () => useContext(PreviewContext);
