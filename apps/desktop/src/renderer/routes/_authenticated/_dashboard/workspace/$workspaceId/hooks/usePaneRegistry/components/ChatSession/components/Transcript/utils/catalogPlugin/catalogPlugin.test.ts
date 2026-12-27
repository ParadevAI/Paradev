import { describe, expect, test } from "bun:test";
import { catalogPlugin } from "./catalogPlugin";

const CATALOG = [
	{
		name: "linear",
		marketplace: "organization-1a2b3c4d-0000-4000-8000-000000000000",
	},
	{ name: "neon" },
];

describe("catalogPlugin", () => {
	test("matches the MCP server name to the plugin", () => {
		expect(catalogPlugin(CATALOG, "neon")).toEqual({ name: "neon" });
	});

	test("matches an organization plugin whose server name has a suffix", () => {
		expect(catalogPlugin(CATALOG, "linear-1a2b3c4d")).toEqual({
			name: "linear",
			marketplace: "organization-1a2b3c4d-0000-4000-8000-000000000000",
		});
	});

	test("finds nothing for a server that is not a plugin", () => {
		expect(catalogPlugin(CATALOG, "my-own-server")).toBeUndefined();
	});
});
