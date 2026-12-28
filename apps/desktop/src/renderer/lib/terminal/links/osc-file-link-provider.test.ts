import { expect, test } from "bun:test";
import { Terminal } from "@xterm/headless";
import type { ILink, Terminal as XTerm } from "@xterm/xterm";
import { TerminalLinkResolver } from "./link-resolver";
import type { DetectedLink } from "./local-link-detector";
import { OscFileLinkProvider } from "./osc-file-link-provider";

const osc8 = (uri: string, text: string) =>
	`\x1b]8;;${uri}\x07${text}\x1b]8;;\x07`;

async function openLinks(output: string, existing: string[], row = 1) {
	const terminal = new Terminal({ cols: 80, allowProposedApi: true });
	await new Promise<void>((resolve) => terminal.write(output, resolve));
	const opened: DetectedLink[] = [];
	const provider = new OscFileLinkProvider(
		terminal as unknown as XTerm,
		new TerminalLinkResolver(async (path) =>
			existing.includes(path) ? { isDirectory: false } : null,
		),
		(_event, link) => opened.push(link),
	);
	const links = await new Promise<ILink[] | undefined>((resolve) =>
		provider.provideLinks(row, resolve),
	);
	for (const link of links ?? []) link.activate({} as MouseEvent, link.text);
	return { links, opened };
}

test("links the text of a file hyperlink to its target", async () => {
	const { links, opened } = await openLinks(
		`Read ${osc8("file:///other/my%20notes.md", "notes")} now`,
		["/other/my notes.md"],
	);
	expect(links?.[0]?.range).toEqual({
		start: { x: 6, y: 1 },
		end: { x: 10, y: 1 },
	});
	expect(opened.map((link) => link.resolvedPath)).toEqual([
		"/other/my notes.md",
	]);
});

test("takes the line from the target, then from the text", async () => {
	const { opened } = await openLinks(
		`${osc8("file:///src/a.ts#L12", "a.ts:99")} ${osc8("file:///src/b.ts", "b.ts:7:3")}`,
		["/src/a.ts", "/src/b.ts"],
	);
	expect(
		opened.map(({ resolvedPath, row, col }) => [resolvedPath, row, col]),
	).toEqual([
		["/src/a.ts", 12, undefined],
		["/src/b.ts", 7, 3],
	]);
});

test("leaves missing files and other schemes to the other providers", async () => {
	const { links } = await openLinks(
		`${osc8("file:///gone.md", "gone.md")} ${osc8("vscode://file/src/a.ts", "a.ts")} ${osc8("https://example.com", "site")}`,
		["/src/a.ts"],
	);
	expect(links).toBeUndefined();
});

test("opens a link that the terminal wrapped from any of its rows", async () => {
	const output = `${" ".repeat(75)}${osc8("file:///src/a.ts", "long-name.ts:42")}`;
	for (const row of [1, 2]) {
		const { links, opened } = await openLinks(output, ["/src/a.ts"], row);
		expect(links?.[0]?.range).toEqual({
			start: { x: 76, y: 1 },
			end: { x: 10, y: 2 },
		});
		expect(opened[0]?.row).toBe(42);
	}
});
