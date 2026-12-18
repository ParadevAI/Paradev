import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { readHtmlPreviewUrl } from "@superset/shared/html-preview";
import { cleanup, render } from "@testing-library/react";
import type { SharedFileDocument } from "../../../../../../../state/fileDocumentStore";
import { HtmlPreviewView } from "./HtmlPreviewView";

// The test DOM would try to load the frame, whose scheme only the desktop's
// main process serves.
const page = (
	window as unknown as {
		happyDOM: {
			settings: { navigation: { disableChildFrameNavigation: boolean } };
		};
	}
).happyDOM;
beforeAll(() => {
	page.settings.navigation.disableChildFrameNavigation = true;
});
afterAll(() => {
	page.settings.navigation.disableChildFrameNavigation = false;
});
afterEach(cleanup);

function textDocument(value: string, revision: string): SharedFileDocument {
	return {
		id: "document",
		workspaceId: "workspace",
		absolutePath: "/repo/out/report.html",
		content: { kind: "text", value, revision },
		dirty: false,
		pendingSave: false,
		saveError: null,
		conflict: null,
		orphaned: false,
		hasExternalChange: false,
		isBinary: false,
		byteSize: value.length,
		setContent: () => {},
		save: async () => ({ status: "saved", revision }),
		compareWithDisk: async () => {},
		reload: async () => {},
		loadUnlimited: async () => {},
		resolveConflict: async () => {},
		clearSaveError: () => {},
		subscribe: () => () => {},
		getVersion: () => 0,
	};
}

function renderView(document: SharedFileDocument) {
	return (
		<HtmlPreviewView
			document={document}
			filePath="out/report.html"
			workspaceId="workspace"
			paneId="pane"
			isActive
			onChangeView={() => {}}
			onForceView={() => {}}
		/>
	);
}

function servedPage(frame: Element | null): string {
	const read = readHtmlPreviewUrl(frame?.getAttribute("src") ?? "");
	if (read.status !== "ok") throw new Error(read.status);
	return new TextDecoder().decode(read.document);
}

test("serves the file from the preview scheme in a sandboxed frame", () => {
	const view = render(
		renderView(textDocument("<h1>Hi</h1><script>go()</script>", "1")),
	);
	const frame = view.container.querySelector("iframe");
	expect(frame?.getAttribute("sandbox")).toBe("allow-scripts");
	expect(frame?.getAttribute("title")).toBe("report.html");
	expect(servedPage(frame)).toContain("<h1>Hi</h1><script>go()</script>");
});

test("loads the new page when the file changes on disk", () => {
	const view = render(renderView(textDocument("<p>step 1</p>", "1")));
	view.rerender(renderView(textDocument("<p>step 2</p>", "2")));
	const page = servedPage(view.container.querySelector("iframe"));
	expect(page).toContain("<p>step 2</p>");
	expect(page).not.toContain("step 1");
});
