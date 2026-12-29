import { expect, jest, mock, spyOn, test } from "bun:test";
import { Terminal } from "@xterm/headless";
import type { ILink, Terminal as XTerm } from "@xterm/xterm";
import { type StatCallback, TerminalLinkResolver } from "./link-resolver";
import type { DetectedLink } from "./local-link-detector";
import { OscFileLinkProvider } from "./osc-file-link-provider";

const osc8 = (uri: string, text: string) =>
	`\x1b]8;;${uri}\x07${text}\x1b]8;;\x07`;

function setup(stat: StatCallback) {
	const terminal = new Terminal({ cols: 80, allowProposedApi: true });
	const opened: DetectedLink[] = [];
	const provider = new OscFileLinkProvider(
		terminal as unknown as XTerm,
		new TerminalLinkResolver(stat),
		(_event, link) => opened.push(link),
	);
	const write = (output: string) =>
		new Promise<void>((resolve) => terminal.write(output, resolve));
	const provide = (row = 1) =>
		new Promise<ILink[] | undefined>((resolve) =>
			provider.provideLinks(row, resolve),
		);
	return { terminal, write, provide, opened };
}

async function openLinks(output: string, existing: string[], row = 1) {
	const { write, provide, opened } = setup(async (path) =>
		existing.includes(path) ? { isDirectory: false } : null,
	);
	await write(output);
	const links = await provide(row);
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

test("accepts mixed-case local file URIs and preserves path casing", async () => {
	const { opened } = await openLinks(
		`${osc8("FiLe://LOCALHOST/tmp/Notes.md", "notes")} ${osc8("FILE:///C:/My%20Docs/File.ts", "file")}`,
		["/tmp/Notes.md", "C:/My Docs/File.ts"],
	);
	expect(opened.map((link) => link.resolvedPath)).toEqual([
		"/tmp/Notes.md",
		"C:/My Docs/File.ts",
	]);
});

test("declines remote file authorities before checking the local disk", async () => {
	const stat = mock(async () => ({ isDirectory: false }));
	const { write, provide } = setup(stat);
	await write(osc8("file://other-host/tmp/a", "a"));
	expect(await provide()).toBeUndefined();
	expect(stat).not.toHaveBeenCalled();
});

test("does not scan adjacent rows of wrapped web links", async () => {
	const { terminal, write, provide } = setup(async () => null);
	await write(osc8("https://example.com", "x".repeat(240)));
	const getLine = spyOn(terminal.buffer.active, "getLine");
	expect(await provide(2)).toBeUndefined();
	expect(new Set(getLine.mock.calls.map(([row]) => row))).toEqual(new Set([1]));
});

test("drops a link rewritten while its filesystem check is pending", async () => {
	const stat = Promise.withResolvers<{ isDirectory: boolean }>();
	const { write, provide } = setup(() => stat.promise);
	await write(osc8("file:///old", "label"));
	const pending = provide();
	await write(`\r${osc8("file:///new", "label")}`);
	stat.resolve({ isDirectory: false });
	expect(await pending).toBeUndefined();
});

test("rejects a stale click and gives the replacement a different xterm identity", async () => {
	const { write, provide, opened } = setup(async () => ({
		isDirectory: false,
	}));
	await write(osc8("file:///old", "label"));
	const [before] = (await provide()) ?? [];
	await write(`\r${osc8("file:///new", "label")}`);
	const [after] = (await provide()) ?? [];
	if (!before || !after) throw new Error("Expected both links");
	expect(after.range).toEqual(before.range);
	expect(after.text).not.toBe(before.text);
	before.activate({} as MouseEvent, before.text);
	expect(opened).toHaveLength(0);
	after.activate({} as MouseEvent, after.text);
	expect(opened[0]).toMatchObject({ text: "label", resolvedPath: "/new" });
});

test("shares pending checks and yields to other providers when a check stalls", async () => {
	const stat = mock(() => new Promise<null>(() => {}));
	const { write, provide } = setup(stat);
	await write(osc8("file:///slow", "slow"));
	jest.useFakeTimers();
	try {
		const requests = [provide(), provide()];
		expect(stat).toHaveBeenCalledTimes(1);
		jest.advanceTimersByTime(250);
		expect(await Promise.all(requests)).toEqual([undefined, undefined]);
	} finally {
		jest.useRealTimers();
	}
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
