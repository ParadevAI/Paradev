export interface MarkdownSample {
	name: string;
	markdown: string;
}

export const WARMUP_SAMPLE: MarkdownSample = {
	name: "warmup",
	markdown:
		"**Ready.** Run `bun test` and read the [notes](https://example.com).",
};

const PARAGRAPH =
	"The list now mounts the rows the first frame can show and adds the rest after the first paint. Each row keeps its own height, so the scroll position does not move when the rest arrive. ";

export const DEV_PROBE_SAMPLES: MarkdownSample[] = [
	{
		name: "short",
		markdown: "Done. The `useChatTiming` probe logs **two** lines per open.",
	},
	{
		name: "prose",
		markdown: [
			"## What changed",
			PARAGRAPH.repeat(2),
			"- The first frame has **two** rows.\n- The rest come in the next frame.\n- Nothing scrolls.",
			PARAGRAPH.repeat(2),
		].join("\n\n"),
	},
	{
		name: "code",
		markdown: [
			"Run this:",
			"```ts\nexport function sum(values: number[]): number {\n\tlet total = 0;\n\tfor (const value of values) total += value;\n\treturn total;\n}\n\nconsole.log(sum([1, 2, 3]));\n```",
			"It prints `6`.",
		].join("\n\n"),
	},
];
