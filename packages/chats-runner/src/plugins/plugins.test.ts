import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { mcpNamespace } from "@superset/dev-runtime/apps";
import { createSessionMcp } from "./plugins.ts";

const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

function fakePi() {
	const servers = new Set<string>();
	return {
		registerMcpServer: (name: string) => servers.add(name),
		unregisterMcpServer: (name: string) => servers.delete(name),
		getAllTools: () =>
			[...servers].map((name) => ({
				name: `mcp__${mcpNamespace(name)}__run`,
				exposure: "deferred",
			})),
	} as unknown as ExtensionAPI;
}

test("a turn logs one line for each server in mcp.json", async () => {
	const agentDir = mkdtempSync(join(tmpdir(), "plugins-"));
	dirs.push(agentDir);
	writeFileSync(
		join(agentDir, "mcp.json"),
		JSON.stringify({
			mcpServers: {
				docs: { url: "https://docs.example.com/mcp" },
				shell: { command: "node", args: ["server.js"] },
			},
		}),
	);
	const lines: string[] = [];
	const mcp = createSessionMcp({
		agentDir,
		apiUrl: "https://api.example.com",
		chatId: "chat-1",
		log: (line) => lines.push(line),
	});
	mcp.extensions[1]?.(fakePi());
	await mcp.startTurn([
		{ name: "dev-notes", displayName: "Notes", description: "", path: "x" },
	]);
	const file = join(agentDir, "mcp.json");
	expect(lines).toEqual([
		`dev-runner: chat chat-1 loads the remote MCP server "docs" from ${file}`,
		`dev-runner: chat chat-1 loads the local MCP server "shell" from ${file}`,
	]);
});
