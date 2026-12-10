import { expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as featureFlags from "../feature-flags";
import { newEnvironmentVersion } from "./overlay-root";

let flagOn = false;
stub(featureFlags, { organizationFlagEnabled: async () => flagOn });

test("a new environment takes 2 only in sfo1 with the flag on, else 1", async () => {
	flagOn = true;
	expect(await newEnvironmentVersion("org", "sfo1")).toBe(2);
	expect(await newEnvironmentVersion("org", "iad1")).toBe(1);
	flagOn = false;
	expect(await newEnvironmentVersion("org", "sfo1")).toBe(1);
});
