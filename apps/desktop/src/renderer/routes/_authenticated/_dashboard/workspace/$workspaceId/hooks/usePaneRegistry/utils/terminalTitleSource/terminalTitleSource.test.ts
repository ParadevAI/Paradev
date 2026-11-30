import { expect, test } from "bun:test";
import { workspaceTrpc } from "@superset/workspace-client";
import { QueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { createTerminalTitleSource } from "./terminalTitleSource";

test("a named terminal with no live runtime keeps its saved name", () => {
	const queryClient = new QueryClient();
	const source = createTerminalTitleSource({
		queryClient,
		workspaceId: "ws-1",
		terminalId: "term-named",
		instanceId: "pane-1",
	});
	let notified = 0;
	const unsubscribe = source.subscribe(() => notified++);

	queryClient.setQueryData(
		getQueryKey(workspaceTrpc.terminal.list, { workspaceId: "ws-1" }, "query"),
		{ sessions: [{ terminalId: "term-named", customTitle: "api server" }] },
	);

	expect(notified).toBeGreaterThan(0);
	expect(source.getSnapshot()).toBe("api server");
	unsubscribe();
});
