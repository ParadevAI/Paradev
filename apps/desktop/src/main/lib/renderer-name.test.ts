import { describe, expect, it } from "bun:test";
import { sentryRendererName } from "./renderer-name";

const browserSession = {} as Electron.Session;

describe("sentryRendererName", () => {
	it("keeps the app's own windows as renderer", () => {
		const appSession = {} as Electron.Session;
		expect(sentryRendererName({ session: appSession }, browserSession)).toBe(
			"renderer",
		);
	});

	it("names web content in the browser session browser-pane", () => {
		expect(
			sentryRendererName({ session: browserSession }, browserSession),
		).toBe("browser-pane");
	});
});
