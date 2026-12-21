import { expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as currentBundle from "../../router/environment/current-bundle";
import { regionDrives } from "./overlay-root";
import * as vercel from "./vercel";

let lookup: "answers" | "fails" | "fails-unnamed" | "hangs" = "answers";
const agentsDrives = new Set(["agent-tools-iad1-cccccccccccc"]);
stub(currentBundle, { currentBundleSha: async () => "c".repeat(64) });
stub(vercel, {
	findDrive: async (name: string) => {
		if (lookup === "fails") throw new Error("Vercel 503");
		if (lookup === "fails-unnamed")
			throw Object.assign(new Error(""), { response: { status: 503 } });
		if (lookup === "hangs") return new Promise<never>(() => {});
		return agentsDrives.has(name) ? { name } : null;
	},
});

test("a region has drives only when today's agents drive is there", async () => {
	expect(await regionDrives("iad1")).toEqual({ found: true });
	expect(await regionDrives("hnd1")).toEqual({ found: false });
});

test("a failed agents drive lookup says why, not that the drive is missing", async () => {
	lookup = "fails";
	try {
		expect(await regionDrives("iad1")).toEqual({ lookupFailed: "Vercel 503" });
	} finally {
		lookup = "answers";
	}
});

test("a failed lookup with an empty message names the HTTP status", async () => {
	lookup = "fails-unnamed";
	try {
		expect(await regionDrives("iad1")).toEqual({ lookupFailed: "HTTP 503" });
	} finally {
		lookup = "answers";
	}
});

test("an agents drive lookup that hangs past its timeout fails", async () => {
	lookup = "hangs";
	try {
		expect(await regionDrives("iad1", 5)).toHaveProperty("lookupFailed");
	} finally {
		lookup = "answers";
	}
});
