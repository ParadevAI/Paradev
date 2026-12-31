import { afterAll, afterEach, expect, test } from "bun:test";
import type { ReactNode } from "react";
import type { ViewStyle } from "react-native";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
mockNative({
	"react-native": {
		View: ({ children, style }: { children?: ReactNode; style: ViewStyle }) => (
			<section data-room={style.minHeight}>{children}</section>
		),
	},
	"@/components/ui/text": { Text: () => null },
	"@/screens/(authenticated)/workspace/[id]/components/ChatNotice": {
		ChatNotice: ({ retrying }: { retrying: boolean }) =>
			retrying ? "spinner" : "retry",
	},
});
const { cleanup, render } = await import("@testing-library/react");
const { OlderMessages } = await import("./OlderMessages");
afterEach(cleanup);

const header = (hasOlder: boolean, page: "idle" | "loading" | "failed") => (
	<OlderMessages
		hasOlder={hasOlder}
		history="loaded"
		onRetryHistory={() => {}}
		page={{
			loading: page === "loading",
			failed: page === "failed",
			retry: () => {},
		}}
		truncated={false}
	/>
);

test("the room above the first row stays the same while pages load, fail and end, so the text does not move", () => {
	const view = render(header(true, "idle"));
	const seen = () => {
		const room = view.container.querySelector("section");
		return [room?.dataset.room, room?.textContent];
	};
	expect(seen()).toEqual(["48", ""]);
	view.rerender(header(true, "loading"));
	expect(seen()).toEqual(["48", "spinner"]);
	view.rerender(header(true, "failed"));
	expect(seen()).toEqual(["48", "retry"]);
	view.rerender(header(false, "idle"));
	expect(seen()).toEqual(["48", ""]);
});

test("a chat that never had older messages has no room above its first row", () => {
	expect(render(header(false, "idle")).container.innerHTML).toBe("");
});
