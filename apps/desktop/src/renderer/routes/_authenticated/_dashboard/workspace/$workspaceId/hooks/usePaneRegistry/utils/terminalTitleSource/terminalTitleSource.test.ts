import { expect, test } from "bun:test";
import { workspaceTrpc } from "@superset/workspace-client";
import { QueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { createTerminalTitleSource } from "./terminalTitleSource";

function setup() {
	const queryClient = new QueryClient();
	const source = createTerminalTitleSource({
		queryClient,
		workspaceId: "ws-1",
		terminalId: "term-named",
		instanceId: "pane-1",
	});
	const setList = (data: unknown) =>
		queryClient.setQueryData(
			getQueryKey(
				workspaceTrpc.terminal.list,
				{ workspaceId: "ws-1" },
				"query",
			),
			data,
		);
	return { source, setList };
}

test("a named terminal with no live runtime keeps its saved name", () => {
	const { source, setList } = setup();
	let notified = 0;
	const unsubscribe = source.subscribe(() => notified++);

	setList({
		sessions: [{ terminalId: "term-named", customTitle: "api server" }],
	});

	expect(notified).toBeGreaterThan(0);
	expect(source.getSnapshot()).toBe("api server");
	unsubscribe();
});

test("a named terminal whose shell died keeps its saved name", () => {
	const { source, setList } = setup();

	setList({
		sessions: [],
		savedNames: [{ terminalId: "term-named", customTitle: "api server" }],
	});

	expect(source.getSnapshot()).toBe("api server");
});
