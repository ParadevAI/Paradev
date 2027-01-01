import { afterAll, expect, test } from "bun:test";
import type { ToolCall } from "@superset/chat/protocol";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

// react-dom keeps the queueMicrotask it loads with, and this DOM's one is dead in later test files.
const { queueMicrotask } = globalThis;
registerDom();
globalThis.queueMicrotask = queueMicrotask;
afterAll(unregisterDom);
const { renderHook } = await import("@testing-library/react");
const { useItemBody } = await import("@superset/chat/react");
const { useChatActivityStore } = await import(
	"../../../stores/chatActivityStore"
);
const { ActivityItemBodies } = await import("./ActivityItemBodies");

test("a tool call from history asks the open transcript for its body", () => {
	const stripped: ToolCall = {
		id: "tool-1",
		kind: "tool_call",
		title: "bun test",
		toolKind: "execute",
		toolName: "Bash",
		status: "completed",
		content: [],
		bodyOmitted: true,
		startedAtMs: 0,
	};
	const requested: string[] = [];
	useChatActivityStore
		.getState()
		.open("activity", [], {}, { request: (ids) => requested.push(...ids) });

	const view = renderHook(() => useItemBody(stripped), {
		wrapper: ActivityItemBodies,
	});

	expect(requested).toEqual(["tool-1"]);
	view.unmount();
	useChatActivityStore.getState().close();
});
