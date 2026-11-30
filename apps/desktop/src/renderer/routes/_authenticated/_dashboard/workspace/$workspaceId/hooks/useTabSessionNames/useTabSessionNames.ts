import type { Tab } from "@superset/panes";
import { workspaceTrpc } from "@superset/workspace-client";
import { useCallback, useRef } from "react";
import type { PaneViewerData } from "../../types";
import {
	shouldClearSessionName,
	soleTerminalId,
} from "./utils/tabSessionNames";

export function useTabSessionNames({ workspaceId }: { workspaceId: string }) {
	const utils = workspaceTrpc.useUtils();
	const { mutateAsync: renameSession } =
		workspaceTrpc.terminal.rename.useMutation();
	const pending = useRef<Promise<unknown>>(Promise.resolve());

	return useCallback(
		(tab: Tab<PaneViewerData>, title: string | undefined) => {
			const terminalId = soleTerminalId(tab);
			if (!terminalId) return;
			pending.current = pending.current
				.then(async () => {
					if (!title) {
						const { sessions } = await utils.terminal.list.fetch(
							{ workspaceId },
							{ staleTime: 0 },
						);
						const session = sessions.find((s) => s.terminalId === terminalId);
						if (
							!shouldClearSessionName(tab.titleOverride, session?.customTitle)
						) {
							return;
						}
					}
					await renameSession({ workspaceId, terminalId, title: title ?? "" });
				})
				.catch((error) =>
					console.warn("[useTabSessionNames] rename failed", { error }),
				)
				.finally(() => utils.terminal.list.invalidate({ workspaceId }));
		},
		[renameSession, utils, workspaceId],
	);
}
