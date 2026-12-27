import { describe, expect, it } from "bun:test";
import { wokenTargetUrls } from "./wokenTargetUrls";

const targets = [
	{ workspaceId: "a", url: "https://a" },
	{ workspaceId: "b", url: "https://b" },
	{ workspaceId: "c", url: "https://c" },
];

describe("wokenTargetUrls", () => {
	it("names only the boxes whose row moved from asleep to awake", () => {
		const previous = new Map([
			["a", "asleep"],
			["b", "awake"],
		]);
		const rows = [
			{ id: "a", status: "awake" },
			{ id: "b", status: "awake" },
			{ id: "c", status: "awake" },
		];
		expect(wokenTargetUrls(previous, rows, targets)).toEqual(["https://a"]);
	});
});
