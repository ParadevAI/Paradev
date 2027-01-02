import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	HOST_COMMANDS,
	RACE_LOOP,
	SERVER_SETUP,
	START_HOST,
	UNIX_COMMANDS,
} from "./commands";

const CLI_COMMANDS = join(
	import.meta.dir,
	"../../../../../../../packages/cli/src/commands",
);
const GLOBAL_FLAGS = new Set(["json", "quiet"]);

const aliases = new Map<string, string>();
for (const group of readdirSync(CLI_COMMANDS)) {
	const meta = join(CLI_COMMANDS, group, "meta.ts");
	if (!existsSync(meta)) continue;
	const list = readFileSync(meta, "utf8").match(/aliases: \[([^\]]*)\]/)?.[1];
	for (const [, alias] of list?.matchAll(/"([^"]+)"/g) ?? []) {
		if (alias) aliases.set(alias, group);
	}
}

const calls = [
	RACE_LOOP,
	START_HOST,
	...SERVER_SETUP.map(({ command }) => command),
	...Object.values(HOST_COMMANDS),
	...UNIX_COMMANDS.map(({ command }) => command),
].flatMap((snippet) => snippet.split(/\bparadev (?=[a-z])/).slice(1));

function readCommand(call: string): string {
	const [group = "", name = ""] = call.split(/\s+/);
	const folder = join(CLI_COMMANDS, aliases.get(group) ?? group);
	const source = [join(folder, name), folder]
		.map((path) => join(path, "command.ts"))
		.find(existsSync);
	if (!source) throw new Error(`The CLI has no "${group} ${name}"`);
	return readFileSync(source, "utf8");
}

const camelCase = (flag: string) =>
	flag.replaceAll(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

describe("commands on the homepage", () => {
	test.each(calls)("paradev %s", (call) => {
		const source = readCommand(call);
		const flags = Array.from(call.matchAll(/--([a-z-]+)/g), ([, flag = ""]) =>
			camelCase(flag),
		).filter((flag) => !GLOBAL_FLAGS.has(flag));
		const required = Array.from(
			source.matchAll(
				/(\w+): (?:string|number)\(\)\s*(?:\.\w+\([^()]*\)\s*)*?\.required\(\)/g,
			),
			([, option]) => option,
		);

		for (const flag of flags) {
			expect(source).toMatch(
				new RegExp(`\\b${flag}: (boolean|string|number)\\(`),
			);
		}
		expect(flags).toEqual(expect.arrayContaining(required));
	});

	test("a workspace on another host names its project", () => {
		expect(HOST_COMMANDS.remote).toContain("--project");
	});
});
