import { describe, expect, test } from "bun:test";
import type { CatalogPlugin } from "renderer/hooks/usePluginCatalog";
import { mcpPickerPlugins } from "./mcpPickerPlugins";

const ORGANIZATION = "organization-aaaaaaaa-1111";

const linear = (marketplace: string, installed: boolean) =>
	({
		name: "linear",
		marketplace,
		installed,
		interface: { displayName: "Linear" },
		connector: "linear_mcp",
		connections: [],
		connectorConnected: true,
	}) as unknown as CatalogPlugin;

const servers = (
	catalog: CatalogPlugin[],
	installedHere?: ReadonlySet<string>,
) =>
	mcpPickerPlugins(catalog, installedHere).map((plugin) => [
		plugin.marketplace,
		plugin.installed,
		plugin.servers,
	]);

describe("mcpPickerPlugins", () => {
	test("predicts the keys two same-named installs get beside each other", () => {
		expect(
			servers([linear("superset", true), linear(ORGANIZATION, true)]),
		).toEqual([
			["superset", true, ["linear"]],
			[ORGANIZATION, true, ["linear-aaaaaaaa"]],
		]);
	});

	test("an organization plugin keeps the plain key while the Paradev one is not installed", () => {
		expect(
			servers([linear("superset", false), linear(ORGANIZATION, true)]),
		).toEqual([
			["superset", false, ["linear"]],
			[ORGANIZATION, true, ["linear"]],
		]);
	});

	test("counts an account that only the same-named plugin lists", () => {
		expect(
			mcpPickerPlugins([linear("superset", false)]).map(
				(plugin) => plugin.connected,
			),
		).toEqual([true]);
	});

	test("an install from the picker marks only the plugin that was picked", () => {
		expect(
			servers(
				[linear("superset", false), linear(ORGANIZATION, false)],
				new Set([`linear@${ORGANIZATION}`]),
			).map(([marketplace, installed]) => [marketplace, installed]),
		).toEqual([
			["superset", false],
			[ORGANIZATION, true],
		]);
	});
});
