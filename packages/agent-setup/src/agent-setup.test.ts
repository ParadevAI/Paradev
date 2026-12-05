import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { provisionAgent } from "./agent-setup";

const root = mkdtempSync(path.join(tmpdir(), "agent-setup-"));
const appHome = path.join(root, "paradev");
const userHome = path.join(root, "home");
const originalEnv = {
	SUPERSET_HOME_DIR: process.env.SUPERSET_HOME_DIR,
	HOME: process.env.HOME,
};

beforeAll(() => {
	process.env.SUPERSET_HOME_DIR = appHome;
	process.env.HOME = userHome;
});

afterAll(() => {
	for (const [key, value] of Object.entries(originalEnv)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

describe("provisionAgent", () => {
	it("refreshes a disabled agent's wrapper without registering its hooks", () => {
		// A disabled agent still launches through its wrapper in Paradev
		// terminals. Left at an old version, Codex's wrapper resolved itself as
		// the real binary and re-launched itself forever.
		const wrapperPath = path.join(appHome, "bin", "codex");
		mkdirSync(path.dirname(wrapperPath), { recursive: true });
		writeFileSync(wrapperPath, "#!/bin/bash\n# Superset agent-wrapper v5\n");

		const failed: string[] = [];
		provisionAgent("codex", false, failed);

		expect(failed).toEqual([]);
		expect(readFileSync(wrapperPath, "utf-8")).toContain("--enable hooks");
		expect(existsSync(path.join(userHome, ".codex", "hooks.json"))).toBe(false);
	});
});
