import { expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { stub } from "../../../test/stub";
import * as currentBundle from "../../router/environment/current-bundle";
import { newEnvironmentVersion } from "./overlay-root";
import * as vercel from "./vercel";

let lookup: "answers" | "fails" | "hangs" = "answers";
const captured: unknown[] = [];
const agentsDrives = new Set(["agent-tools-iad1-cccccccccccc"]);
stub(currentBundle, { currentBundleSha: async () => "c".repeat(64) });
stub(vercel, {
	findDrive: async (name: string) => {
		if (lookup === "fails") throw new Error("Vercel 503");
		if (lookup === "hangs") return new Promise<never>(() => {});
		return agentsDrives.has(name) ? { name } : null;
	},
});
stub(Sentry, {
	captureException: (error: unknown) => {
		captured.push(error);
		return "";
	},
});

function collectWarnings() {
	const lines: string[] = [];
	return { lines, warn: (line: string) => lines.push(line) };
}

test("a new environment takes 2 in a region with today's agents drive, else 1 with a warning", async () => {
	const warnings = collectWarnings();
	expect(await newEnvironmentVersion("iad1", warnings)).toBe(2);
	expect(warnings.lines).toEqual([]);
	expect(await newEnvironmentVersion("hnd1", warnings)).toBe(1);
	expect(warnings.lines).toHaveLength(1);
	expect(warnings.lines[0]).toContain("hnd1 has no agents drive");
});

test("a failed agents drive lookup reports the error and makes the environment version 1", async () => {
	lookup = "fails";
	captured.length = 0;
	const warnings = collectWarnings();
	try {
		expect(await newEnvironmentVersion("iad1", warnings)).toBe(1);
		expect(captured).toHaveLength(1);
		expect(warnings.lines[0]).toContain("lookup in iad1 failed");
	} finally {
		lookup = "answers";
	}
});

test("an agents drive lookup that hangs past its timeout makes the environment version 1", async () => {
	lookup = "hangs";
	captured.length = 0;
	try {
		expect(
			await newEnvironmentVersion("iad1", { timeoutMs: 5, warn: () => {} }),
		).toBe(1);
		expect(captured).toHaveLength(1);
	} finally {
		lookup = "answers";
	}
});
