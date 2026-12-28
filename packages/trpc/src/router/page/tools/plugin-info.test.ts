import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../../test/stub";
import * as pluginConnections from "../../plugins/connections";
import type { PluginManifest } from "../../plugins/manifest";

let enabled: pluginConnections.InstalledPlugin | null = null;
let anyInstall: { manifest: PluginManifest }[] = [];

stub(pluginConnections, { installedPlugin: async () => enabled });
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

beforeEach(() => {
	enabled = null;
	anyInstall = [];
});

describe("installedPluginInfo", () => {
	test("describes the organization plugin the viewer runs, not the same-named Paradev one", async () => {
		enabled = {
			id: "install-1",
			manifest: organizationNeon,
			marketplace: "organization-org-1",
			connector: undefined,
		};
		expect(await installedPluginInfo("viewer-1", "neon")).toEqual({
			label: "Acme Neon",
			accountless: true,
		});
	});

	test("describes the Paradev plugin when the organization one is turned off", async () => {
		anyInstall = [{ manifest: organizationNeon }];
		expect(await installedPluginInfo("viewer-1", "neon")).toEqual({
			label: "Neon",
			accountless: false,
		});
	});

	test("knows no plugin the viewer has not installed and Paradev does not ship", async () => {
		expect(await installedPluginInfo("viewer-1", "acme-tools")).toBeNull();
	});
});
