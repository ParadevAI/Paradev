import { describe, expect, test } from "bun:test";
import { frameNavigation } from "./frameNavigation";

const src = "https://abc.frame.usercontent.example/versions/1/";

describe("frameNavigation", () => {
	test("never hands a custom scheme to the OS", () => {
		for (const url of [
			"superset://new-session/model",
			"paradev://voice",
			"tel:123",
			"intent://x",
		]) {
			for (const isTopFrame of [true, false]) {
				expect(
					frameNavigation({ url, isTopFrame, navigationType: "click" }, src),
				).toBe("block");
			}
		}
	});

	test("loads the page's own origin and subframes", () => {
		expect(frameNavigation({ url: `${src}next/`, isTopFrame: true }, src)).toBe(
			"load",
		);
		expect(
			frameNavigation({ url: "https://cdn.example/x", isTopFrame: false }, src),
		).toBe("load");
		expect(
			frameNavigation({ url: "about:blank", isTopFrame: false }, src),
		).toBe("load");
		expect(
			frameNavigation({ url: "blob:https://abc/1", isTopFrame: false }, src),
		).toBe("load");
		expect(
			frameNavigation({ url: "data:text/html,x", isTopFrame: true }, src),
		).toBe("block");
	});

	test("opens a clicked link to another site outside the frame", () => {
		expect(
			frameNavigation(
				{
					url: "https://example.com",
					isTopFrame: true,
					navigationType: "click",
				},
				src,
			),
		).toBe("open");
	});
});
