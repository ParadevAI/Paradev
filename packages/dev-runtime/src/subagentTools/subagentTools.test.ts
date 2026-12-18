import { afterAll, describe, expect, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createExecServer, execServerHandler } from "@superset/exec-server";
import type { ToolDefinition } from "@superset_sh/harness/embed";
import { createBoxHost } from "../boxHost/index.ts";
import { boxHostClient } from "../runTurnStep/index.ts";
import { devTool, fileTools, refuseCommand } from "./subagentTools.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "subagent-tools-")));
const agentDir = join(root, "agent");
const scratch = join(root, "scratch");
const bin = join(root, "bin");
for (const dir of [
	join(agentDir, "skills/trip"),
	join(agentDir, "rules"),
	scratch,
	bin,
])
	mkdirSync(dir, { recursive: true });
writeFileSync(join(agentDir, "skills/trip/SKILL.md"), "Plan trips.");
writeFileSync(join(agentDir, "AGENTS.md"), "private");
symlinkSync(join(agentDir, "AGENTS.md"), join(scratch, "sneaky.md"));
writeFileSync(join(bin, "dev"), '#!/bin/sh\necho "dev $* in $DEV_GROUP_ID"\n');
chmodSync(join(bin, "dev"), 0o755);

const server = createExecServer({ root: join(root, "jobs"), cwd: agentDir });
afterAll(() => {
	server.stopAll();
	rmSync(root, { recursive: true, force: true });
});
const handler = execServerHandler(server, () => true);
const box = boxHostClient(
	createBoxHost({
		boxKey: "dev",
		ensureBox: async () => ({
			boxId: "box",
			url: "http://box.test",
			token: "t",
			expiresAt: Number.MAX_SAFE_INTEGER,
		}),
		env: {
			DEV_GROUP_ID: "g1",
			PATH: `${bin}:${process.env.PATH ?? "/usr/bin:/bin"}`,
		},
		fetch: async (url, init) => handler(new Request(url, init)),
	}),
	"s1",
);
const folders = { scratch, read: [join(agentDir, "skills")] };
const tools = Object.fromEntries(
	fileTools(box, "s1", folders, ["read", "ls", "grep", "write", "edit"]).map(
		(t) => [t.name, t],
	),
);

async function call(tool: ToolDefinition, params: Record<string, unknown>) {
	const result = await tool.execute(
		"c1",
		params as never,
		undefined,
		undefined,
		{
			cwd: scratch,
		} as never,
	);
	return (result.content as { text: string }[]).map((c) => c.text).join("");
}

describe("a helper's file tools", () => {
	test("are the ones its type names, never bash", () => {
		expect(Object.keys(tools).sort()).toEqual([
			"edit",
			"grep",
			"ls",
			"read",
			"write",
		]);
	});

	test("read its scratch folder and the folders it's given, nothing else however the path is spelt", async () => {
		expect(
			await call(tools.read!, { path: join(agentDir, "skills/trip/SKILL.md") }),
		).toContain("Plan trips.");
		for (const path of [
			join(agentDir, "AGENTS.md"),
			join(agentDir, "skills/../AGENTS.md"),
			"sneaky.md",
		])
			await expect(call(tools.read!, { path })).rejects.toThrow(/may not read/);
		await expect(
			call(tools.ls!, { path: join(agentDir, "rules") }),
		).rejects.toThrow(/may not read/);
		await expect(
			call(tools.grep!, { pattern: "private", path: agentDir }),
		).rejects.toThrow(/may not read/);
	});

	test("write and edit only in the scratch folder", async () => {
		await call(tools.write!, { path: "draft/plan.md", content: "Day 1" });
		await call(tools.edit!, {
			path: "draft/plan.md",
			edits: [{ oldText: "Day 1", newText: "Day 1: Alfama" }],
		});
		expect(readFileSync(join(scratch, "draft/plan.md"), "utf8")).toBe(
			"Day 1: Alfama",
		);
		await expect(
			call(tools.write!, {
				path: join(agentDir, "rules/new.md"),
				content: "x",
			}),
		).rejects.toThrow(/may not write/);
		expect(existsSync(join(agentDir, "rules/new.md"))).toBe(false);
	});
});

describe("a helper's dev tool", () => {
	test("allows only the read commands", () => {
		for (const args of [
			["chat", "read", "--limit", "5"],
			["members"],
			["task", "list"],
			["task", "show", "t1"],
			["file", "list"],
			["triggers"],
			["triggers", "events", "--status", "handled"],
		])
			expect(refuseCommand(args)).toBeNull();
		for (const args of [
			["reply", "hi"],
			["task", "done", "t1"],
			["ask", "x"],
		])
			expect(refuseCommand(args)).toContain("can only read");
	});

	test("runs an allowed command in the box with the turn's env, each word quoted, and never a refused one", async () => {
		const tool = devTool(box, "s1");
		expect(await call(tool, { args: ["task", "show", "a b; rm -rf /"] })).toBe(
			"dev task show a b; rm -rf / in g1",
		);
		await expect(call(tool, { args: ["reply", "hi"] })).rejects.toThrow(
			/can only read/,
		);
	});
});
