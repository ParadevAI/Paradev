import { afterEach, expect, mock, test } from "bun:test";
import { HTML_PREVIEW_MAX_BYTES } from "@superset/shared/html-preview";
import { cleanup, render } from "@testing-library/react";
import { FRAME_PRESS_CHANNEL, type FramePress } from "shared/frame-press";
import type { ViewProps } from "../../types";
import { HtmlPreviewView } from "./HtmlPreviewView";

afterEach(cleanup);

function props(value: string) {
	return {
		document: { content: { kind: "text", value } },
		filePath: "/index.html",
	} as ViewProps;
}

test("the size limit counts encoded bytes for multibyte HTML", () => {
	const text = "é".repeat(HTML_PREVIEW_MAX_BYTES / 2 + 1);
	const view = render(<HtmlPreviewView {...props(text)} />);
	expect(view.container.textContent).toContain(
		"This preview is too large to show.",
	);
	expect(view.container.querySelector("iframe")).toBeNull();
});

test("only a native press over this file's frame activates its pane", () => {
	const settings = (
		window as unknown as {
			happyDOM: {
				settings: { navigation: { disableChildFrameNavigation: boolean } };
			};
		}
	).happyDOM.settings.navigation;
	const disabled = settings.disableChildFrameNavigation;
	const ipc = {
		on: mock((_channel: string, _press: (point: FramePress) => void) => {}),
		off: mock(() => {}),
	};
	const original = window.ipcRenderer;
	const elementFromPoint = document.elementFromPoint;
	const activate = mock(() => {});
	try {
		settings.disableChildFrameNavigation = true;
		Object.assign(window, { ipcRenderer: ipc });
		const view = render(
			<HtmlPreviewView {...props("<p>hi</p>")} onFramePointerDown={activate} />,
		);
		const frame = view.getByTitle("index.html");
		const other = document.createElement("iframe");
		document.elementFromPoint = (x, y) => (x === 4 && y === 2 ? frame : other);
		const [channel, press] = ipc.on.mock.calls[0];
		expect(channel).toBe(FRAME_PRESS_CHANNEL);
		press({ x: 1, y: 2 });
		expect(activate).not.toHaveBeenCalled();
		press({ x: 4, y: 2 });
		expect(activate).toHaveBeenCalledTimes(1);
		view.unmount();
		expect(ipc.off).toHaveBeenCalledWith(FRAME_PRESS_CHANNEL, press);
	} finally {
		cleanup();
		settings.disableChildFrameNavigation = disabled;
		window.ipcRenderer = original;
		document.elementFromPoint = elementFromPoint;
	}
});
