import { afterAll, afterEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { useRef } = await import("react");

/** Like the iOS svg view, which ignores a dash array that is taken away. */
function StickyDashIcon({ strokeDasharray }: { strokeDasharray?: string }) {
	const drawn = useRef(strokeDasharray);
	drawn.current = strokeDasharray ?? drawn.current;
	return <i data-outline={drawn.current ? "dashed" : "solid"} />;
}

mockNative({
	"@/components/ui/icon": { Icon: StickyDashIcon },
	"@/screens/(authenticated)/components/CloudIcon": { CloudIcon: () => null },
});
const { cleanup, render } = await import("@testing-library/react");
const { CloudStateGlyph } = await import("./CloudStateGlyph");

afterEach(cleanup);

test("a cloud workspace that wakes up gets its solid outline back", () => {
	const view = render(<CloudStateGlyph state="asleep" />);
	const outline = () =>
		view.container.querySelector("i")?.getAttribute("data-outline");
	const outlines = [outline()];
	for (const state of ["waking", "awake", "asleep"] as const) {
		view.rerender(<CloudStateGlyph state={state} />);
		outlines.push(outline());
	}
	expect(outlines).toEqual(["dashed", "solid", "solid", "dashed"]);
});
