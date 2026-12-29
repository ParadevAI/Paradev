import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../../test/stub";
import * as pluginConnections from "../../plugins/connections";
import type { PluginManifest } from "../../plugins/manifest";

let enabled: pluginConnections.InstalledPlugin[] = [];
let anyInstall: { manifest: PluginManifest; marketplace: string }[] = [];

stub(pluginConnections, {
	installedPlugin: async (
		_userId: string,
		plugin: string,
		marketplace?: string,
	) => {
		const matches = enabled.filter(
			(install) => !marketplace || install.marketplace === marketplace,
		);
		if (matches.length > 1) {
			throw new pluginConnections.AmbiguousPluginError(
				plugin,
				matches.map((install) => install.marketplace),
			);
		}
		return matches[0] ?? null;
	},
});
stub(db, {
	select: () => ({
		from: () => ({
			where: () => ({ orderBy: () => ({ limit: async () => anyInstall }) }),
		}),
	}),
});

const { installedPluginInfo } = await import("./plugin-info");

const organizationNeon: PluginManifest = {
	name: "neon",
	version: "1.0.0",
	extensions: { superset: { interface: { displayName: "Acme Neon" } } },
};

const organizationInstall: pluginConnections.InstalledPlugin = {
	id: "install-1",
	manifest: organizationNeon,
	marketplace: "organization-org-1",
	connector: undefined,
};

beforeEach(() => {
	enabled = [];
	anyInstall = [];
});

describe("installedPluginInfo", () => {
	test("describes the organization plugin the viewer runs, not the same-named Paradev one", async () => {
		enabled = [organizationInstall];
		expect(await installedPluginInfo("viewer-1", "neon")).toEqual({
			label: "Acme Neon",
			accountless: true,
			marketplace: "organization-org-1",
		});
	});

	test("describes the named one of two same-named installs", async () => {
		enabled = [
			organizationInstall,
			{ ...organizationInstall, id: "install-2", marketplace: "superset" },
		];
		const label = async (marketplace: string) =>
			(await installedPluginInfo("viewer-1", "neon", marketplace))?.label;

		expect(await label("organization-org-1")).toBe("Acme Neon");
		expect(await label("superset")).toBe("Neon");
	});

	test("describes the Paradev plugin when the organization one is turned off", async () => {
		anyInstall = [
			{ manifest: organizationNeon, marketplace: "organization-org-1" },
		];
		expect(await installedPluginInfo("viewer-1", "neon")).toEqual({
			label: "Neon",
			accountless: false,
			marketplace: "superset",
		});
	});

	test("knows no plugin the viewer has not installed and Paradev does not ship", async () => {
		expect(await installedPluginInfo("viewer-1", "acme-tools")).toBeNull();
	});
});
