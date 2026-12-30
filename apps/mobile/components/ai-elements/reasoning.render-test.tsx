import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { i18n } from "@superset/i18n";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
mockNative({
	"@/components/ai-elements/message": { MessageResponse: () => null },
});
const { cleanup, render } = await import("@testing-library/react");
const { Reasoning, ReasoningTrigger } = await import("./reasoning");

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
afterEach(cleanup);

test.each([
	[{ isStreaming: true }, "Thinking..."],
	[{ duration: 0 }, "Thought for 1 second"],
	[{ duration: 4 }, "Thought for 4 seconds"],
])("a thought with %p reads %p", (props, text) => {
	const view = render(
		<Reasoning {...props}>
			<ReasoningTrigger />
		</Reasoning>,
	);
	expect(view.container.textContent).toBe(text);
});
