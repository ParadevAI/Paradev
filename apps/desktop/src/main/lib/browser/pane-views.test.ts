import { expect, mock, test } from "bun:test";
import { EventEmitter } from "node:events";
import { type BrowserWindow, WebContentsView } from "electron";
import { paneViews } from "./pane-views";

function createWindow(addChildView: (view: WebContentsView) => void) {
	return Object.assign(new EventEmitter(), {
		webContents: new EventEmitter(),
		contentView: { addChildView, removeChildView() {} },
	}) as unknown as BrowserWindow;
}

test("browser panes opt out of Electron's automatic focus on navigation", () => {
	const window = createWindow(() => {});

	try {
		paneViews.create("background", window, "about:blank");
		expect(WebContentsView).toHaveBeenLastCalledWith({
			webPreferences: expect.objectContaining({ focusOnNavigation: false }),
		});
	} finally {
		paneViews.destroy("background");
	}
});

test("a background browser has a viewport before it joins the window", () => {
	const attach = mock((view: WebContentsView) => {
		expect(view.setVisible).toHaveBeenLastCalledWith(false);
		expect(view.setBounds).toHaveBeenLastCalledWith(
			expect.objectContaining({ width: 1280, height: 720 }),
		);
	});

	try {
		paneViews.create("offscreen", createWindow(attach), "about:blank");
		expect(attach).toHaveBeenCalledTimes(1);
	} finally {
		paneViews.destroy("offscreen");
	}
});
