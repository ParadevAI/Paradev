import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const REPO_SCRIPTS = resolve(import.meta.dir, "../../../../../.paradev");

let parent: string;
let checkout: string;

beforeEach(() => {
	parent = mkdtempSync(join(tmpdir(), "cloud-setup-"));
	checkout = join(parent, "checkout");
	cpSync(REPO_SCRIPTS, join(checkout, ".paradev"), { recursive: true });
	writeFileSync(
		join(checkout, ".env"),
		"SUPERSET_WORKSPACE_NAME=cloud-test-id\nNEON_API_KEY=first-boot-key\n",
	);
	mkdirSync(join(parent, "bin"));
	stub("neonctl", `echo '[{"id":"br-workspace","name":"cloud-test-id"}]'`);
});

afterEach(() => rmSync(parent, { recursive: true, force: true }));

function stub(name: string, body: string) {
	writeFileSync(join(parent, "bin", name), `#!/usr/bin/env bash\n${body}\n`, {
		mode: 0o755,
	});
}

function bootAgain() {
	return spawnSync("bash", [join(checkout, ".paradev/setup.cloud.sh")], {
		encoding: "utf8",
		env: {
			PATH: `${join(parent, "bin")}:${process.env.PATH}`,
			HOME: parent,
			SUPERSET_SANDBOX_WORKSPACE_ID: "test-id",
			NEON_PROJECT_ID: "project",
			NEON_API_KEY: "current-key",
		},
	});
}

test("a boot after setup removes unreadable keys and seeds nothing", () => {
	const calls = join(parent, "bun-calls");
	stub("bun", `echo "$NODE_ENV $NEON_API_KEY $*" >> '${calls}'`);

	expect(bootAgain().status).toBe(0);
	expect(readFileSync(calls, "utf8")).toBe(
		"development current-key run db:drop-unreadable-jwks\n",
	);
});

test("a boot after setup reports a failed key cleanup and still succeeds", () => {
	stub("bun", "exit 1");

	const boot = bootAgain();

	expect(boot.status).toBe(0);
	expect(boot.stdout).toContain("Skipped steps:");
	expect(boot.stdout).toContain("- Remove inherited signing keys");
});
