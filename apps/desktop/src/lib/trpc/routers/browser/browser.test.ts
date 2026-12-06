import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { browserManager } from "main/lib/browser/browser-manager";
import { createBrowserRouter } from "./browser";

function stubCapture(capturePage: () => Promise<unknown>) {
	return spyOn(browserManager, "getWebContents").mockReturnValue({
		capturePage,
	} as unknown as Electron.WebContents);
}

const caller = () =>
	createBrowserRouter()
		.createCaller({} as never)
		.captureView({ paneId: "p" });

describe("browser.captureView", () => {
	afterEach(() => {
		mock.restore();
	});

	test("still fails on capture errors other than a missing frame", async () => {
		stubCapture(async () => {
			throw new Error("Object has been destroyed");
		});
		await expect(caller()).rejects.toThrow("Object has been destroyed");
	});

	test("returns no image when the view presented no frame", async () => {
		stubCapture(async () => {
			throw new Error("UnknownVizError");
		});
		expect(await caller()).toEqual({ dataUrl: null });
	});
});
