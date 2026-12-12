import { expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { stub } from "../../../test/stub";
import * as currentBundle from "../../router/environment/current-bundle";
import { newEnvironmentVersion } from "./overlay-root";
import * as vercel from "./vercel";

let lookup: "answers" | "fails" | "hangs" = "answers";
const captured: unknown[] = [];
const warned: string[] = [];
const agentsDrives = new Set([
	"agent-tools-iad1-cccccccccccc",
	"agent-tools-hnd1-bbbbbbbbbbbb",
]);
stub(currentBundle, {
	currentBundleSha: async () => "c".repeat(64),
	recentBundleShas: async () => ["c".repeat(64), "b".repeat(64)],
});
stub(vercel, {
	findDrive: async (name: string) => {
		if (lookup === "fails") throw new Error("Vercel 503");
		if (lookup === "hangs") return new Promise<never>(() => {});
		return agentsDrives.has(name) ? { name } : null;
	},
});
stub(console, {
	warn: (line: string) => {
		warned.push(line);
	},
});
stub(Sentry, {
	captureException: (error: unknown) => {
		captured.push(error);
		return "";
	},
});

test("a new environment takes 2 in a region with today's agents drive, else 1", async () => {
	expect(await newEnvironmentVersion("iad1")).toBe(2);
	expect(await newEnvironmentVersion("fra1")).toBe(1);
});

test("a region still publishing today's agents drive takes 2 from an older bundle's, with a warning", async () => {
	warned.length = 0;
	expect(await newEnvironmentVersion("iad1")).toBe(2);
	expect(warned).toEqual([]);
	expect(await newEnvironmentVersion("hnd1")).toBe(2);
	expect(warned).toHaveLength(1);
	expect(warned[0]).toContain("bbbbbbbbbbbb has one");
});

test("a failed agents drive lookup reports the error and makes the environment version 1", async () => {
	lookup = "fails";
	try {
		expect(await newEnvironmentVersion("iad1")).toBe(1);
		expect(captured).toHaveLength(1);
	} finally {
		lookup = "answers";
	}
});

test("an agents drive lookup that hangs past its timeout makes the environment version 1", async () => {
	lookup = "hangs";
	captured.length = 0;
	try {
		expect(await newEnvironmentVersion("iad1", 5)).toBe(1);
		expect(captured).toHaveLength(1);
	} finally {
		lookup = "answers";
	}
});
