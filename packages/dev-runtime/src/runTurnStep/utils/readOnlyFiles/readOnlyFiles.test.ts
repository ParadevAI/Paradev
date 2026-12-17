import { expect, test } from "bun:test";
import type { ExtensionAPI } from "@superset_sh/harness/embed";
import { readOnlyFilesExtension } from "./readOnlyFiles.ts";

test("write and edit are blocked on a read-only file, by relative or full path", async () => {
	let onCall: ((event: unknown) => Promise<unknown>) | undefined;
	readOnlyFilesExtension("/agent", ["/agent/AGENTS.md"])({
		on: (name: string, handler: (event: unknown) => Promise<unknown>) => {
			if (name === "tool_call") onCall = handler;
		},
	} as unknown as ExtensionAPI);
	const call = (toolName: string, path: string) =>
		onCall?.({ type: "tool_call", toolName, input: { path } });
	expect(await call("write", "AGENTS.md")).toMatchObject({ block: true });
	expect(await call("edit", "/agent/AGENTS.md")).toMatchObject({
		block: true,
	});
	expect(await call("write", "/agent/memory/you.md")).toBeUndefined();
	expect(await call("read", "/agent/AGENTS.md")).toBeUndefined();
});
