import { expect, test } from "bun:test";
import { z } from "zod";
import type { ApiClient } from "../../context";
import { resolveTracker, trackerInput } from "./tracker";

test("paradev and its old name superset both mean Paradev tasks", async () => {
	for (const name of ["paradev", "superset"]) {
		const tracker = trackerInput.parse(name);
		expect(await resolveTracker({} as ApiClient, tracker)).toBe("superset");
	}
});

test("the tool schema offers only the current names", () => {
	expect(
		JSON.stringify(z.toJSONSchema(trackerInput, { io: "input" })),
	).toContain('"enum":["paradev","linear"]');
	expect(trackerInput.safeParse("jira").success).toBe(false);
});
