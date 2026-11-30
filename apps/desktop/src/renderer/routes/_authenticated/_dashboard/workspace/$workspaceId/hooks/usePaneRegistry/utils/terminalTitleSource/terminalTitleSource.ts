import type { PaneTitleSource } from "@superset/panes";
import { workspaceTrpc } from "@superset/workspace-client";
import { hashKey, type QueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { terminalRuntimeRegistry } from "renderer/lib/terminal/terminal-runtime-registry";
import { getTerminalName } from "../terminalName";

interface TerminalListData {
	sessions: Array<{ terminalId: string; customTitle: string | null }>;
	savedNames?: Array<{ terminalId: string; customTitle: string }>;
}

export function createTerminalTitleSource({
	queryClient,
	workspaceId,
	terminalId,
	instanceId,
}: {
	queryClient: QueryClient;
	workspaceId: string;
	terminalId: string;
	instanceId: string;
}): PaneTitleSource {
	const listKey = getQueryKey(
		workspaceTrpc.terminal.list,
		{ workspaceId },
		"query",
	);
	const listHash = hashKey(listKey);
	const savedName = () => {
		const list = queryClient.getQueryData<TerminalListData>(listKey);
		const byId = (entry: { terminalId: string }) =>
			entry.terminalId === terminalId;
		return (
			list?.savedNames?.find(byId)?.customTitle ??
			list?.sessions.find(byId)?.customTitle
		);
	};

	return {
		subscribe: (callback) => {
			const stopRuntime = terminalRuntimeRegistry.onTitleChange(
				terminalId,
				callback,
				instanceId,
			);
			const stopList = queryClient.getQueryCache().subscribe((event) => {
				if (event.query.queryHash === listHash) callback();
			});
			return () => {
				stopRuntime();
				stopList();
			};
		},
		getSnapshot: () =>
			getTerminalName({
				runtimeTitle: terminalRuntimeRegistry.getTitle(terminalId, instanceId),
				customTitle: savedName(),
			}),
	};
}
