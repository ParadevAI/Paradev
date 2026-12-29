import { expect, test } from "bun:test";
import { pluginDetailSearch } from "./pluginDetailSearch";

test("a browser sign-in that returns with only a name is for the Paradev plugin", () => {
	expect(pluginDetailSearch({ connected: "" }).marketplace).toBe("superset");
	expect(pluginDetailSearch({ error: "oauth_denied" }).marketplace).toBe(
		"superset",
	);
	expect(pluginDetailSearch({}).marketplace).toBeUndefined();
	expect(
		pluginDetailSearch({ connected: "", marketplace: "organization-1" })
			.marketplace,
	).toBe("organization-1");
});
