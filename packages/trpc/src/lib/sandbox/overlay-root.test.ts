import { expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as currentBundle from "../../router/environment/current-bundle";
import * as featureFlags from "../feature-flags";
import { newEnvironmentVersion } from "./overlay-root";
import * as vercel from "./vercel";

let flagOn = false;
const agentsDrives = new Set(["agent-tools-iad1-cccccccccccc"]);
stub(featureFlags, { organizationFlagEnabled: async () => flagOn });
stub(currentBundle, { currentBundleSha: async () => "c".repeat(64) });
stub(vercel, {
	findDrive: async (name: string) => (agentsDrives.has(name) ? { name } : null),
});

test("a new environment takes 2 with the flag on in a region with today's agents drive, else 1", async () => {
	flagOn = true;
	expect(await newEnvironmentVersion("org", "iad1")).toBe(2);
	expect(await newEnvironmentVersion("org", "fra1")).toBe(1);
	flagOn = false;
	expect(await newEnvironmentVersion("org", "iad1")).toBe(1);
});
