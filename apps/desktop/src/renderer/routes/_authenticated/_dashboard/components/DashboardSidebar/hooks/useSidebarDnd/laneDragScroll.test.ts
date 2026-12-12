import { expect, test } from "bun:test";
import { createLaneDragScroll } from "./laneDragScroll";

test("counts the scroll after the fold settled, not the clamp during it", async () => {
	const scroller = { scrollTop: 3000 };
	const scroll = createLaneDragScroll(1);
	scroll.start(scroller);
	scroller.scrollTop = 1300;
	expect(scroll.scrolledSinceFold()).toBe(0);
	await Bun.sleep(5);
	expect(scroll.scrolledSinceFold()).toBe(0);
	scroller.scrollTop = 400;
	expect(scroll.scrolledSinceFold()).toBe(900);
	scroll.stop();
	expect(scroll.scrolledSinceFold()).toBe(0);
});
