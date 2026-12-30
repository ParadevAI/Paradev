import { afterAll, afterEach, expect, test } from "bun:test";
import type { ToolCall } from "@superset/chat/protocol";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const TOOL_CALL_ITEM =
	"@/screens/(authenticated)/workspace/[id]/components/ChatRowView/components/ToolCallItem";
mockNative({
	[`${TOOL_CALL_ITEM}/components/PluginIcon`]: {
		hasPluginIcon: () => false,
		PluginIcon: () => null,
	},
});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { toolCall } = await import("../../fixtures");
const { ToolCallItem } = await import("./ToolCallItem");

afterEach(cleanup);

function header(status: ToolCall["status"]) {
	const item = toolCall("tool", {
		title: "rm -rf dist",
		toolKind: "execute",
		status,
		content: [{ type: "terminal", command: "rm -rf dist", output: "output" }],
	});
	return render(<ToolCallItem item={item} />).getByRole("button");
}

test.each([
	["completed", "rm -rf dist"],
	["declined", "rm -rf distDenied"],
	["canceled", "rm -rf distStopped"],
] as const)("a %s call reads %p", (status, text) => {
	expect(header(status).textContent).toBe(text);
});

test("a failed call still says so when its output is open", () => {
	const row = header("failed");
	expect(row.textContent).toBe("rm -rf distFailed");
	fireEvent.click(row);
	expect(document.body.textContent).toContain("output");
	expect(row.textContent).toBe("rm -rf distFailed");
});
