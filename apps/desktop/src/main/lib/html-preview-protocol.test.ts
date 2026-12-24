import { describe, expect, test } from "bun:test";
import {
	HTML_PREVIEW_CSP,
	HTML_PREVIEW_MAX_BYTES,
	HTML_PREVIEW_POINTER_DOWN,
	htmlPreviewUrl,
} from "@superset/shared/html-preview";
import {
	htmlPreviewProtocolHandler,
	leavesHtmlPreview,
} from "./html-preview-protocol";

describe("htmlPreviewProtocolHandler", () => {
	test("a file at the byte limit can still report pointer presses", async () => {
		const html = "<h1>Page</h1>".padEnd(HTML_PREVIEW_MAX_BYTES);
		const response = htmlPreviewProtocolHandler(
			new Request(htmlPreviewUrl(html, "file")),
		);
		expect(response.status).toBe(200);
		const body = await response.text();
		expect(body.endsWith(html)).toBe(true);
		expect(body).toContain(HTML_PREVIEW_POINTER_DOWN);
	});

	test.each([
		'<!doctype html><html><head data-title="a > b">',
		"<!-- License -->\n<!DOCTYPE html>",
		'<?xml version="1.0"?>\n<!DOCTYPE html>',
		"<!--><!---><!-- License --!><!doctype html>",
	])("keeps %s before the listener and the file's own script restrictions after it", async (head) => {
		const rest = `<meta http-equiv="Content-Security-Policy" content="script-src 'none'"></head><body>Page</body></html>`;
		const response = htmlPreviewProtocolHandler(
			new Request(htmlPreviewUrl(head + rest, "file")),
		);
		const body = await response.text();
		expect(body.startsWith(head)).toBe(true);
		expect(body.slice(head.length, body.indexOf(rest))).toContain(
			HTML_PREVIEW_POINTER_DOWN,
		);
		expect(body.endsWith(rest)).toBe(true);
	});

	test("an abruptly closed comment cannot put the listener inside a textarea", async () => {
		const content = "<textarea>--></textarea><p>Example</p>";
		const response = htmlPreviewProtocolHandler(
			new Request(htmlPreviewUrl(`<!-->${content}`, "file")),
		);
		expect((await response.text()).endsWith(content)).toBe(true);
	});

	test("serves the document with the preview policy as a header", async () => {
		const response = htmlPreviewProtocolHandler(
			new Request(htmlPreviewUrl("<p>hi</p>")),
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-security-policy")).toBe(
			HTML_PREVIEW_CSP,
		);
		expect(response.headers.get("content-type")).toBe(
			"text/html; charset=utf-8",
		);
		expect(await response.text()).toBe("<p>hi</p>");
	});

	test("refuses anything that is not a preview document", () => {
		expect(
			htmlPreviewProtocolHandler(
				new Request("superset-preview://document/secret"),
			).status,
		).toBe(404);
		expect(
			htmlPreviewProtocolHandler(
				new Request(htmlPreviewUrl("x".repeat(HTML_PREVIEW_MAX_BYTES + 1))),
			).status,
		).toBe(413);
	});
});

describe("leavesHtmlPreview", () => {
	test("stops a preview frame going anywhere but another preview document", () => {
		const preview = htmlPreviewUrl("<p>hi</p>");
		expect(leavesHtmlPreview(preview, "https://example.com/?leak=1")).toBe(
			true,
		);
		expect(leavesHtmlPreview(preview, "about:blank")).toBe(true);
		expect(leavesHtmlPreview(preview, htmlPreviewUrl("<p>next</p>"))).toBe(
			false,
		);
		expect(leavesHtmlPreview("about:blank", preview)).toBe(false);
		expect(
			leavesHtmlPreview("http://localhost:9185/", "https://example.com/"),
		).toBe(false);
	});
});
