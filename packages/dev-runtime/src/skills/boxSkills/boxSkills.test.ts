import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createExecServer,
	type ExecServer,
	execServerHandler,
} from "@superset/exec-server";
import { createExecClient, type ExecFetch } from "@superset/exec-server/client";
import {
	packPluginBundle,
	unpackPluginBundle,
} from "@superset/shared/plugins/bundle";
import { type BoxHost, createBoxHost } from "../../boxHost/index.ts";
import type { StoredSkill } from "../skillFile/skillFile.ts";
import { buildSkillIndex, skillFolder } from "../skillIndex/skillIndex.ts";
import { createSkillStore } from "../skillStore/skillStore.ts";
import { type BoxSkillPaths, syncBoxSkills } from "./boxSkills.ts";

let root: string;
let paths: BoxSkillPaths;
let server: ExecServer;
let calls: string[];
let fetch: ExecFetch;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "box-skills-"));
	paths = { home: join(root, "home"), drive: join(root, "agent") };
	mkdirSync(join(paths.drive, "skills", "standup"), { recursive: true });
	writeFileSync(
		join(paths.drive, "skills", "standup", "SKILL.md"),
		"---\nname: standup\ndescription: Run the standup.\n---\n",
	);
	server = createExecServer({ root: join(root, "jobs"), cwd: root });
	const handle = execServerHandler(server, () => true);
	calls = [];
	fetch = (url, init) => {
		calls.push(url.slice(url.indexOf("/exec/v1/") + "/exec/v1/".length));
		return handle(new Request(url, init));
	};
});

afterEach(() => {
	server.stopAll();
	rmSync(root, { recursive: true, force: true });
});

const PLATFORM: StoredSkill[] = [
	{
		name: "guide",
		folder: "guide",
		description: "A platform guide.",
		text: "---\nname: guide\ndescription: A platform guide.\n---\n",
	},
];

function checkBundle(says: string) {
	const encode = (text: string) => new TextEncoder().encode(text);
	return packPluginBundle(
		new Map([
			["plugin.json", encode('{"name":"tools"}')],
			[
				"skills/check/SKILL.md",
				encode("---\nname: check\ndescription: Run scripts/check.sh.\n---\n"),
			],
			["skills/check/scripts/check.sh", encode(`#!/bin/sh\necho ${says}\n`)],
		]),
		new Set(["skills/check/scripts/check.sh"]),
	);
}

async function turn(version: string): Promise<BoxHost> {
	const store = createSkillStore({
		platform: PLATFORM,
		readPlugin: async ({ version: at }) => ({
			version: at,
			tree: unpackPluginBundle(
				checkBundle(at === "1.0.0" ? "first" : "second"),
			),
		}),
		devFiles: {
			"skills/standup/SKILL.md":
				"---\nname: standup\ndescription: Run the standup.\n---\n",
		},
	});
	const skills = await buildSkillIndex({
		store,
		plugins: [{ name: "tools", marketplace: "organization-o1", version }],
	});
	const host = createBoxHost({
		boxKey: "dev-1",
		ensureBox: async () => ({
			boxId: "box-1",
			url: "http://box",
			token: "t",
			expiresAt: Number.MAX_SAFE_INTEGER,
		}),
		fetch,
		prepare: async (client) => {
			await syncBoxSkills({ client, skills, store, sessionId: "s1", paths });
		},
	});
	await host.processList({});
	return host;
}

async function run(host: BoxHost, command: string): Promise<string> {
	const { processId } = await host.processStart({
		sessionId: "s1",
		callId: "run",
		command,
	});
	let read = await host.processRead({
		sessionId: "s1",
		processId,
		fromOffset: 0,
		waitMs: 5_000,
	});
	let output = read.chunk;
	while (read.status === "running") {
		read = await host.processRead({
			sessionId: "s1",
			processId,
			fromOffset: read.nextOffset,
			waitMs: 5_000,
		});
		output += read.chunk;
	}
	return output.trim();
}

const linked = (name: string) => join(paths.home, ".agents", "skills", name);

test("after the first call each skill is linked and a skill script runs", async () => {
	const host = await turn("1.0.0");
	const script = join(linked("check"), "scripts", "check.sh");
	expect(statSync(script).mode & 0o111).toBe(0o111);
	expect(await run(host, script)).toBe("first");
	expect(readlinkSync(linked("standup"))).toBe(
		join(paths.drive, "skills", "standup"),
	);
	expect(readdirSync(join(paths.drive, ".cache", "skills")).sort()).toEqual([
		"check@1.0.0",
		expect.stringMatching(/^guide@[0-9a-f]{12}$/),
	]);
});

test("a second turn with no skill change writes and unpacks nothing", async () => {
	await turn("1.0.0");
	calls = [];
	await turn("1.0.0");
	expect(calls.filter((method) => method === "fs/writeFile")).toEqual([]);
	expect(calls.filter((method) => method === "process/start")).toEqual([]);
	expect(calls.at(-1)).toBe("process/list");
});

test("a new plugin version is unpacked next to the old one and the link moves to it", async () => {
	await turn("1.0.0");
	calls = [];
	const host = await turn("1.1.0");
	expect(calls.filter((method) => method === "fs/writeFile")).toHaveLength(1);
	const cache = join(paths.drive, ".cache", "skills");
	expect(readdirSync(cache)).toContain("check@1.0.0");
	expect(readlinkSync(linked("check"))).toBe(join(cache, "check@1.1.0"));
	expect(await run(host, join(linked("check"), "scripts", "check.sh"))).toBe(
		"second",
	);
});

test("a plugin skill whose folder is not its name is linked at its name, where the prompt says its files are", async () => {
	const encode = (text: string) => new TextEncoder().encode(text);
	const store = createSkillStore({
		platform: [],
		readPlugin: async ({ version }) => ({
			version,
			tree: unpackPluginBundle(
				packPluginBundle(
					new Map([
						["plugin.json", encode('{"name":"tools"}')],
						[
							"skills/run-checks/SKILL.md",
							encode("---\nname: check-all\ndescription: Checks.\n---\n"),
						],
						["skills/run-checks/notes.md", encode("from run-checks")],
					]),
					new Set(),
				),
			),
		}),
		devFiles: {},
	});
	const skills = await buildSkillIndex({
		store,
		plugins: [
			{ name: "tools", marketplace: "organization-o1", version: "1.0.0" },
		],
	});
	await syncBoxSkills({
		client: createExecClient({ baseUrl: "http://box", token: "t", fetch }),
		skills,
		store,
		sessionId: "s1",
		paths,
	});
	expect(skillFolder("check-all")).toBe("~/.agents/skills/check-all");
	expect(readdirSync(join(paths.home, ".agents", "skills"))).toEqual([
		"check-all",
	]);
	expect(readFileSync(join(linked("check-all"), "notes.md"), "utf8")).toBe(
		"from run-checks",
	);
});
