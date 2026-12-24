import { describe, expect, test } from "bun:test";
import type { BrowserWindow } from "electron";
import { resolveAppWindow } from "./context";

function appWindow() {
	const mainFrame = { routingId: 1 };
	const webContents = { mainFrame } as unknown as Electron.WebContents;
	const window = { id: 1, webContents } as unknown as BrowserWindow;
	return { window, webContents, mainFrame };
}

const always = () => true;

describe("resolveAppWindow", () => {
	test("accepts the main frame of a registered app window", () => {
		const { window, webContents, mainFrame } = appWindow();
		const event = { sender: webContents, senderFrame: mainFrame } as never;
		expect(resolveAppWindow(event, () => window, always)).toBe(window);
	});

	test("rejects a subframe of the app window", () => {
		const { window, webContents } = appWindow();
		const event = {
			sender: webContents,
			senderFrame: { routingId: 2 },
		} as never;
		expect(resolveAppWindow(event, () => window, always)).toBeNull();
	});

	test("rejects a webview guest hosted by the app window", () => {
		const { window } = appWindow();
		const guestFrame = { routingId: 3 };
		const guest = { mainFrame: guestFrame } as unknown as Electron.WebContents;
		const event = { sender: guest, senderFrame: guestFrame } as never;
		expect(resolveAppWindow(event, () => window, always)).toBeNull();
	});

	test("rejects a window that is not a registered app window", () => {
		const { window, webContents, mainFrame } = appWindow();
		const event = { sender: webContents, senderFrame: mainFrame } as never;
		expect(
			resolveAppWindow(
				event,
				() => window,
				() => false,
			),
		).toBeNull();
	});

	test("rejects a sender with no window", () => {
		const { webContents, mainFrame } = appWindow();
		const event = { sender: webContents, senderFrame: mainFrame } as never;
		expect(resolveAppWindow(event, () => null, always)).toBeNull();
	});
});
