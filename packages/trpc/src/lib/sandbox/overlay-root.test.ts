import { expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { stub } from "../../../test/stub";
import * as currentBundle from "../../router/environment/current-bundle";
import * as featureFlags from "../feature-flags";
import { newEnvironmentVersion } from "./overlay-root";
import * as vercel from "./vercel";

let flagOn = false;
let lookup: "answers" | "fails" = "answers";
const captured: unknown[] = [];
const agentsDrives = new Set(["agent-tools-iad1-cccccccccccc"]);
stub(featureFlags, { organizationFlagEnabled: async () => flagOn });
stub(currentBundle, { currentBundleSha: async () => "c".repeat(64) });
stub(vercel, {
	findDrive: async (name: string) => {
		if (lookup === "fails") throw new Error("Vercel 503");
		return agentsDrives.has(name) ? { name } : null;
	},
});
stub(Sentry, {
	captureException: (error: unknown) => {
		captured.push(error);
		return "";
	},
});

test("a new environment takes 2 with the flag on in a region with today's agents drive, else 1", async () => {
	flagOn = true;
	expect(await newEnvironmentVersion("org", "iad1")).toBe(2);
	expect(await newEnvironmentVersion("org", "fra1")).toBe(1);
	flagOn = false;
	expect(await newEnvironmentVersion("org", "iad1")).toBe(1);
});

test("a failed agents drive lookup reports the error and makes the environment version 1", async () => {
	flagOn = true;
	lookup = "fails";
	try {
		expect(await newEnvironmentVersion("org", "iad1")).toBe(1);
		expect(captured).toHaveLength(1);
	} finally {
		lookup = "answers";
	}
});
