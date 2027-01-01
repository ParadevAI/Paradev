import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
mockNative({
	"@legendapp/list/react-native": await import("@legendapp/list/react"),
	uniwind: {
		useResolveClassNames: () => ({}),
		withUniwind: () => () => null,
	},
});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { Pressable, Text } = await import("react-native");
const { Conversation } = await import("./conversation");
afterEach(cleanup);

/** The list mounts rows only once it has a size; happy-dom lays nothing out. */
HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 402, 874);

const DATA = [{ id: "approval" }];
const LABEL = "Allow once";

test("a shown row takes a new handler when its data is unchanged", async () => {
	const beforeLoad = mock();
	const afterLoad = mock();
	const conversation = (onPress: () => void) => (
		<Conversation
			data={DATA}
			keyExtractor={({ id }) => id}
			renderItem={() => (
				<Pressable onPress={onPress}>
					<Text>{LABEL}</Text>
				</Pressable>
			)}
		/>
	);
	const view = render(conversation(beforeLoad));
	await view.findByText(LABEL);
	view.rerender(conversation(afterLoad));
	fireEvent.click(view.getByText(LABEL));

	expect(beforeLoad).not.toHaveBeenCalled();
	expect(afterLoad).toHaveBeenCalledTimes(1);
});
