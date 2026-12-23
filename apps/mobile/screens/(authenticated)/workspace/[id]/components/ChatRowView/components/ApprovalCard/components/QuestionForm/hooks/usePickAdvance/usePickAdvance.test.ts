import { describe, expect, it } from "bun:test";
import { createPickAdvance } from "./usePickAdvance";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("createPickAdvance", () => {
	it("restarts the hold when a second pick lands inside it", async () => {
		const pages: number[] = [];
		const { advanceTo } = createPickAdvance((page) => pages.push(page), 40);
		advanceTo(1);
		await wait(25);
		advanceTo(1);
		await wait(25);
		expect(pages).toEqual([]);
		await wait(30);
		expect(pages).toEqual([1]);
	});

	it("does not advance when cancelled inside the hold, as Skip does", async () => {
		const pages: number[] = [];
		const { advanceTo, cancel } = createPickAdvance(
			(page) => pages.push(page),
			30,
		);
		advanceTo(1);
		await wait(10);
		cancel();
		await wait(40);
		expect(pages).toEqual([]);
	});
});
