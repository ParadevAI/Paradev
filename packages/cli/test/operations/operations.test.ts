import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OPERATIONS } from "@superset/tools";

const COMMANDS_DIR = join(import.meta.dir, "../../src/commands");

describe("shared operations", () => {
	it("have unique MCP names and CLI paths", () => {
		const names = OPERATIONS.map((operation) => operation.name);
		const paths = OPERATIONS.map((operation) => operation.cli.join(" "));
		expect(new Set(names).size).toBe(names.length);
		expect(new Set(paths).size).toBe(paths.length);
	});

	for (const operation of OPERATIONS) {
		it(`${operation.name} runs from \`${operation.cli.join(" ")}\``, () => {
			const file = join(COMMANDS_DIR, ...operation.cli, "command.ts");
			expect(existsSync(file)).toBe(true);
			expect(readFileSync(file, "utf8")).toContain("runOperation(");
		});
	}
});
