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
import type { ToolDefinition } from "@superset_sh/harness/embed";
import { createBoxClient } from "../boxClient/index.ts";
import { localBox } from "../localBox/index.ts";
import {
	DEV_COMMAND_MS,
	devTool,
	fileTools,
	helperBash,
	refuseCommand,
} from "./subagentTools.ts";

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

afterAll(() => {
	rmSync(root, { recursive: true, force: true });
});
const local = localBox({ root: join(root, "box") });
const commandLimits: number[] = [];
const box = createBoxClient({
	box: async () => local.commands,
	dirs: { ...local.dirs, agent: agentDir },
	env: {
		DEV_GROUP_ID: "g1",
		PATH: `${bin}:${process.env.PATH ?? "/usr/bin:/bin"}`,
	},
	commandEnv: async ({ maxRuntimeMs }) => {
		commandLimits.push(maxRuntimeMs);
		return { DEV_TURN_TOKEN: `token-for-${maxRuntimeMs}` };
	},
});
const folders = { scratch, read: [join(agentDir, "skills")] };
const tools = Object.fromEntries(
	fileTools(box, "s1", folders, ["read", "ls", "grep", "write", "edit"]).map(
		(t) => [t.name, t],
	),
);

async function call(
	tool: ToolDefinition,
	params: Record<string, unknown>,
	callId = "c1",
) {
	const result = await tool.execute(
		callId,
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
	test("are the ones its type names", () => {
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
			["thread", "list"],
			["thread", "read", "3f2a81c0"],
		])
			expect(refuseCommand(args)).toBeNull();
		for (const args of [
			["reply", "hi"],
			["task", "done", "t1"],
			["ask", "x"],
			["thread", "stop", "3f2a81c0"],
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

	test("returns only the end of a long output, and says so", async () => {
		const long = join(root, "long");
		mkdirSync(long);
		writeFileSync(
			join(long, "dev"),
			"#!/bin/sh\nseq 1 200000 | sed 's/^/message /'\n",
		);
		chmodSync(join(long, "dev"), 0o755);
		const chatty = createBoxClient({
			box: async () => local.commands,
			dirs: { ...local.dirs, agent: agentDir },
			env: { PATH: `${long}:${process.env.PATH ?? "/usr/bin:/bin"}` },
		});
		const text = await call(devTool(chatty, "s1"), { args: ["chat", "read"] });
		expect(text.length).toBeLessThan(60_000);
		expect(text).toStartWith("(Only the end of a long output");
		expect(text).toEndWith("message 200000");
	});

	test("runs with its short limit, so its token lasts no longer", async () => {
		commandLimits.length = 0;
		await call(devTool(box, "s1"), { args: ["members"] }, "c-members");
		expect(commandLimits.at(-1)).toBe(DEV_COMMAND_MS);
		expect(DEV_COMMAND_MS).toBeLessThanOrEqual(60_000);
	});
});

describe("a helper's bash", () => {
	const bash = helperBash({
		box,
		sessionId: "s1",
		cwd: scratch,
		limits: { minMs: 50, foregroundMs: 30_000 },
	});

	test("runs in the box in its working folder, with its own token for its limit", async () => {
		commandLimits.length = 0;
		expect(
			(
				await call(bash, { command: 'pwd; echo "$DEV_TURN_TOKEN"' }, "c-pwd")
			).trim(),
		).toBe(`${scratch}\ntoken-for-30000`);
		expect(commandLimits).toEqual([30_000]);
	});

	test("is refused run_in_background and starts nothing", async () => {
		commandLimits.length = 0;
		await expect(
			call(bash, { command: "sleep 1", run_in_background: true }, "c-bg"),
		).rejects.toThrow(/helper can't run commands in the background/);
		expect(commandLimits).toEqual([]);
	});

	test("stops a command past its limit and says so", async () => {
		await expect(
			call(bash, { command: "sleep 5; echo late", timeout: 100 }, "c-slow"),
		).rejects.toThrow(/timed out after .* and was stopped/);
	});
});
