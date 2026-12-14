import { expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { stub } from "../../../test/stub";
import * as currentBundle from "../../router/environment/current-bundle";
import { regionHasDrives } from "./overlay-root";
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

test("a region has drives only when today's agents drive is there", async () => {
	expect(await regionHasDrives("iad1")).toBe(true);
	expect(await regionHasDrives("hnd1")).toBe(false);
});

test("a failed agents drive lookup reports the error and answers no", async () => {
	lookup = "fails";
	captured.length = 0;
	try {
		expect(await regionHasDrives("iad1")).toBe(false);
		expect(captured).toHaveLength(1);
	} finally {
		lookup = "answers";
	}
});

test("an agents drive lookup that hangs past its timeout answers no", async () => {
	lookup = "hangs";
	captured.length = 0;
	try {
		expect(await regionHasDrives("iad1", 5)).toBe(false);
		expect(captured).toHaveLength(1);
	} finally {
		lookup = "answers";
	}
});
