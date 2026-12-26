import { expect, test } from "bun:test";
import { ChatMarkdown } from "@superset/chat-ui/ChatMarkdown";
import { renderToStaticMarkup } from "react-dom/server";
import {
	LOCAL_PATH_PREFIX,
	remarkLocalPathLinks,
} from "./remarkLocalPathLinks";

function hrefs(markdown: string): string[] {
	const html = renderToStaticMarkup(
		<ChatMarkdown remarkPlugins={[remarkLocalPathLinks]}>
			{markdown}
		</ChatMarkdown>,
	);
	return [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1] ?? "");
}

test("relative and absolute file links survive the markdown hardening", () => {
	expect(
		hrefs(
			"[a](src/app.ts:12) [b](/Users/me/x.ts#L3) [c](.git/) [d](package.json:4) [e](file:///tmp/a.ts)",
		).map((href) => decodeURIComponent(href.slice(LOCAL_PATH_PREFIX.length))),
	).toEqual([
		"src/app.ts:12",
		"/Users/me/x.ts#L3",
		".git/",
		"package.json:4",
		"file:///tmp/a.ts",
	]);
});

test("web links are left as they are", () => {
	expect(hrefs("[site](https://example.com/a) [mail](mailto:a@b.co)")).toEqual([
		"https://example.com/a",
		"mailto:a@b.co",
	]);
});

test("links with other schemes stay blocked", () => {
	expect(hrefs("[v](vscode://file/x.ts) [s](slack://open)")).toEqual([]);
});

test("a sandbox file link resolves from the workspace root", () => {
	expect(
		hrefs(
			"[Watch](sandbox:/workspace/plans/local/my%20demo.mp4) [notes](sandbox:/workspace/notes.md)",
		),
	).toEqual(hrefs("[Watch](plans/local/my%20demo.mp4) [notes](notes.md)"));
});

test("sandbox URLs cannot point outside the workspace", () => {
	for (const path of [
		"/etc/private.mp4",
		"//other/workspace/demo.mp4",
		"/workspace/../out.mp4",
		"/workspace/%2e%2e/out.mp4",
		"/workspace/%252e%252e/out.mp4",
		"/workspace/%2Fetc/file.mp4",
		"/workspace/file:///x.mp4",
	]) {
		expect(hrefs(`[Watch](sandbox:${path})`)).toEqual([]);
	}
});

test("a sandbox image keeps the workspace image renderer", () => {
	const html = renderToStaticMarkup(
		<ChatMarkdown
			remarkPlugins={[remarkLocalPathLinks]}
			allowedTags={{ "workspace-image": ["source"] }}
		>
			{"![preview](sandbox:/workspace/plans/local/clip.gif)"}
		</ChatMarkdown>,
	);
	expect(html).toContain('source="plans/local/clip.gif"');
});

test("a sandbox URL with an empty authority works inside a table", () => {
	expect(
		hrefs("|File|\n|---|\n|[Notes](sandbox:///workspace/docs/notes.md)|"),
	).toEqual(hrefs("[Notes](docs/notes.md)"));
});

test("file URL images go to the workspace renderer without a browser file request", () => {
	const html = renderToStaticMarkup(
		<ChatMarkdown
			remarkPlugins={[remarkLocalPathLinks]}
			allowedTags={{ "workspace-image": ["source"] }}
		>
			{"![preview](file:///workspace/demo.gif)"}
		</ChatMarkdown>,
	);
	expect(html).toContain('source="file:///workspace/demo.gif"');
	expect(html).not.toContain("<img");
});

test("sandbox file locations preserve line and column ranges after path validation", () => {
	expect(
		hrefs(
			"[line](sandbox:/workspace/src/app.ts:12) [range](sandbox:/workspace/app.ts:12:3-18:5)",
		),
	).toEqual(hrefs("[line](./src/app.ts:12) [range](./app.ts:12:3-18:5)"));
	expect(
		hrefs(
			"[escape](sandbox:/workspace/../private.ts:12) [scheme](sandbox:/workspace/file:///tmp/x:12)",
		),
	).toEqual([]);
});
