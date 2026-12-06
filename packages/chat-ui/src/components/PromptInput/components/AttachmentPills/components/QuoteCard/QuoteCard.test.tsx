import { afterAll, afterEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, render } = await import("@testing-library/react");
const { QuoteCard } = await import("./QuoteCard");

afterEach(cleanup);
afterAll(() => {
	if (!alreadyRegistered) GlobalRegistrator.unregister();
});

test("blank lines before the quote are not counted", () => {
	const view = render(
		<QuoteCard
			text={"\n  \n\tbun run test:stories\nbun run build:storybook"}
			onRemove={() => {}}
		/>,
	);
	expect(view.getByText("Quote · 2 lines")).toBeDefined();
});
