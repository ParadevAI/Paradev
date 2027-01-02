import { afterAll, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const results = [false, true];
mockNative({
	"@/components/ui/icon": { Icon: () => null },
	"expo-clipboard": { setStringAsync: async () => results.shift() },
});
const { act, fireEvent, render } = await import("@testing-library/react");
const { CommandBox } = await import("./CommandBox");

test("says Copied only when the text reached the clipboard", async () => {
	const button = render(
		<CommandBox command="git push" preview="git push" />,
	).getByRole("button");
	const press = () => act(async () => void fireEvent.click(button));

	await press();
	expect(button.getAttribute("aria-label")).toBe("Copy command");
	await press();
	expect(button.getAttribute("aria-label")).toBe("Copied");
	expect(results).toEqual([]);
});
