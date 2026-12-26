import { afterAll, afterEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, render } = await import("@testing-library/react");
const { MessageComposer } = await import("../../MessageComposer");

afterEach(cleanup);
afterAll(() => {
	if (!alreadyRegistered) GlobalRegistrator.unregister();
});

test("editing a sent message can be saved before the first keystroke", async () => {
	const view = render(
		<MessageComposer
			placeholder="Edit message"
			mentionProviders={[]}
			initialMarkdown="Merging now"
			onCancel={() => {}}
			onSubmit={() => undefined}
		/>,
	);
	await act(async () => {});
	expect(
		(view.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled,
	).toBe(false);
});
