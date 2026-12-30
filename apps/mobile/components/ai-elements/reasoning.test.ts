import { afterAll, afterEach, expect, test } from "bun:test";
import { createElement } from "react";
import { mockNativeUi } from "@/lib/testing/mockNativeUi";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
mockNativeUi();
afterAll(unregisterDom);
const { cleanup, render } = await import("@testing-library/react");
const { Reasoning, ReasoningTrigger } = await import("./reasoning");

afterEach(cleanup);

test.each([
	[{ isStreaming: true }, "Thinking..."],
	[{ duration: 0 }, "Thought for 1 second"],
	[{ duration: 4 }, "Thought for 4 seconds"],
])("a thought with %p reads %p", (props, text) => {
	const view = render(
		createElement(Reasoning, props, createElement(ReasoningTrigger)),
	);
	expect(view.container.textContent).toBe(text);
});
