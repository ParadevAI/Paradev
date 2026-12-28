import { expect, test } from "bun:test";
import { devPluginRefs } from "./dev-plugin-refs";

test("a turned-off install does not hide the same-named one that is on", () => {
	const off = {
		name: "neon",
		marketplace: "organization-org-1",
		version: "1.0.0",
		enabled: false,
	};
	const on = {
		name: "neon",
		marketplace: "superset",
		version: "2.0.0",
		enabled: true,
	};

	expect(devPluginRefs(["neon"], [off, on])).toEqual([
		{ name: "neon", marketplace: "superset", version: "2.0.0" },
	]);
});
