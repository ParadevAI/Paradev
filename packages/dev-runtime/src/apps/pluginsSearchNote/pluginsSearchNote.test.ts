import { expect, test } from "bun:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { BY_MEMBER } from "../switchOnCard/index.ts";
import {
	PARADEV_SEARCH_TOOL,
	pluginsSearchNoteExtension,
} from "./pluginsSearchNote.ts";

const found = {
	plugins: [
		{ name: "linear", displayName: "Linear", status: "ready" },
		{ name: "gmail", displayName: "Gmail", status: "ready" },
		{ name: "notion", displayName: "Notion", status: "needs_connection" },
	],
};

function onResult(devPlugins: string[], who?: string) {
	let handler: ((event: unknown) => Promise<unknown>) | undefined;
	pluginsSearchNoteExtension({ devPlugins: new Set(devPlugins), who })({
		on: (name: string, on: (event: unknown) => Promise<unknown>) => {
			if (name === "tool_result") handler = on;
		},
	} as unknown as ExtensionAPI);
	return (toolName: string, structuredContent: unknown) =>
		handler?.({ type: "tool_result", toolName, structuredContent }) as Promise<
			{ content: { type: "text"; text: string }[] } | undefined
		>;
}

test("a plugin ready for the owner but not on for the Dev reads as not on, with the call that shows the card", async () => {
	const result = await onResult(["linear"])(PARADEV_SEARCH_TOOL, {
		structuredContent: found,
	});
	const text = result?.content.map((part) => part.text).join("\n") ?? "";
	expect(JSON.parse(text.slice(0, text.lastIndexOf("}") + 1))).toEqual({
		plugins: [
			{ name: "linear", displayName: "Linear", status: "ready" },
			{ name: "gmail", displayName: "Gmail", status: "not_on_for_you" },
			{ name: "notion", displayName: "Notion", status: "needs_connection" },
		],
	});
	expect(text).toContain("plugins_request_connection");
});

test("for a group's Dev the note names the member whose Paradev it uses, not an owner", async () => {
	const result = await onResult([], BY_MEMBER.who)(PARADEV_SEARCH_TOOL, found);
	const text = result?.content[0]?.text ?? "";
	expect(text).toContain("the member whose Paradev you use gets a card");
	expect(text).not.toContain("your owner");
});

test("a search where every ready plugin is on for the Dev, and other tools, are left as they are", async () => {
	const call = onResult(["linear", "gmail"]);
	expect(await call(PARADEV_SEARCH_TOOL, found)).toBeUndefined();
	expect(await call("mcp__paradev__tasks_list", found)).toBeUndefined();
});
