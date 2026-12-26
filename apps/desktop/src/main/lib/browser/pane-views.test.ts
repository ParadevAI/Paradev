import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { type BrowserWindow, WebContentsView } from "electron";
import { paneViews } from "./pane-views";

test("browser panes opt out of Electron's automatic focus on navigation", () => {
	const window = Object.assign(new EventEmitter(), {
		webContents: new EventEmitter(),
		contentView: { addChildView() {}, removeChildView() {} },
	}) as unknown as BrowserWindow;

	try {
		paneViews.create("background", window, "about:blank");
		expect(WebContentsView).toHaveBeenLastCalledWith({
			webPreferences: expect.objectContaining({ focusOnNavigation: false }),
		});
	} finally {
		paneViews.destroy("background");
	}
});
