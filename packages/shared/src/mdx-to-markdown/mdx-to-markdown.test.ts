import { expect, test } from "bun:test";
import { mdxToMarkdown } from "./mdx-to-markdown";

test("drops ESM lines and MDX comments, and keeps code as written", () => {
	const source = [
		'import { Video } from "./Video";',
		"",
		"Before {/* TODO",
		"<video>",
		"*/}after `<id>` text.",
		"",
		"```ts",
		'import x from "y";',
		"const a = <Tag />;",
		"```",
	].join("\n");
	expect(mdxToMarkdown(source)).toBe(
		[
			"Before after `<id>` text.",
			"",
			"```ts",
			'import x from "y";',
			"const a = <Tag />;",
			"```",
		].join("\n"),
	);
});

test("renders a component through its renderer and unwraps an unknown one", () => {
	const source = [
		'<Note title="A > B" icon={<Icon />}>',
		"  Body with <Unknown>**kept** text</Unknown>.",
		"",
		"  ```bash",
		"  run",
		"  ```",
		"</Note>",
		"",
		'<Gone id="1" />',
	].join("\n");
	expect(
		mdxToMarkdown(source, {
			components: {
				Note: ({ attributes, children }) =>
					`**${attributes.title}**\n\n${children}`,
			},
		}),
	).toBe(
		[
			"**A > B**",
			"",
			"Body with **kept** text.",
			"",
			"```bash",
			"run",
			"```",
		].join("\n"),
	);
});

test("turns an HTML table into a Markdown table", () => {
	expect(
		mdxToMarkdown(
			"<table><thead><tr><th>Metric</th><th>After</th></tr></thead><tbody><tr><td><code>ps</code> a|b</td><td><strong>1</strong></td></tr></tbody></table>",
		),
	).toBe(
		["| Metric | After |", "| --- | --- |", "| `ps` a\\|b | **1** |"].join(
			"\n",
		),
	);
});

test("turns inline HTML and media into Markdown with absolute URLs", () => {
	const source = [
		'See <a href="/pricing">the <strong>plans</strong></a> and [docs](/docs) or [x](//cdn/x).',
		"",
		'<video aria-label="Demo"><source src="/demo.mp4" type="video/mp4" /></video>',
		"",
		"<figure>",
		"  <blockquote>",
		"    <p>Quoted text.</p>",
		"  </blockquote>",
		"</figure>",
	].join("\n");
	expect(mdxToMarkdown(source, { baseUrl: "https://example.com" })).toBe(
		[
			"See [the **plans**](https://example.com/pricing) and [docs](https://example.com/docs) or [x](//cdn/x).",
			"",
			"[Video: Demo](https://example.com/demo.mp4)",
			"",
			"> Quoted text.",
		].join("\n"),
	);
});

test("resolves prose expressions and keeps the rest of the text", () => {
	expect(
		mdxToMarkdown("Mail {SUPPORT} about {unknown}, a < b, <https://x.dev>.", {
			resolveExpression: (source) =>
				source === "SUPPORT" ? "help@example.com" : undefined,
		}),
	).toBe("Mail help@example.com about {unknown}, a < b, <https://x.dev>.");
});

test("keeps an unclosed tag as text", () => {
	expect(mdxToMarkdown("Use <id> here.\n\n<b>bold</b>")).toBe(
		"Use <id> here.\n\n**bold**",
	);
});
