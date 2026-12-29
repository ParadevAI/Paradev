import { beforeEach, describe, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";
import * as lookup from "../../../lib/connectors/lookup";
import * as pluginConnections from "../../plugins/connections";
import { approvedMarketplace } from "./approved-marketplace";

const ORG = "org-1";
const ORGANIZATION = `organization-${ORG}`;

let installs: pluginConnections.InstalledPlugin[] = [];
let connection: Record<string, unknown> | null = null;

stub(pluginConnections, { enabledPlugins: async () => installs });
stub(lookup, {
	connectionById: async (
		_id: string,
		options: { includeDisconnected?: boolean } = {},
	) =>
		connection?.disconnectedAt && !options.includeDisconnected
			? null
			: connection,
});

const install = (
	marketplace: string,
	connector: string | undefined,
	organizationId?: string,
): pluginConnections.InstalledPlugin => ({
	id: marketplace,
	manifest: { name: "neon", version: "1.0.0" },
	marketplace,
	connector,
	organizationId,
});

const approved = () => approvedMarketplace("viewer-1", ORG, "neon", "conn-1");

beforeEach(() => {
	connection = {
		connector: "acme_neon",
		connectedByUserId: "viewer-1",
		organizationId: ORG,
	};
});

describe("approvedMarketplace", () => {
	test("is the only install that can use the approved connection", async () => {
		installs = [
			install(ORGANIZATION, "acme_neon", ORG),
			install("superset", "neon_mcp"),
		];
		expect(await approved()).toBe(ORGANIZATION);
	});

	test("stays the same when the approved account was disconnected", async () => {
		installs = [
			install(ORGANIZATION, "acme_neon", ORG),
			install("superset", "neon_mcp"),
		];
		connection = { ...connection, disconnectedAt: new Date(0) };
		expect(await approved()).toBe(ORGANIZATION);
	});

	test("is the install of the organization that holds the connection", async () => {
		installs = [
			install("organization-org-2", "acme_neon", "org-2"),
			install(ORGANIZATION, "acme_neon", ORG),
		];
		expect(await approved()).toBe(ORGANIZATION);
	});

	test("is nothing when both installs can use the connection", async () => {
		installs = [
			install(ORGANIZATION, "acme_neon", ORG),
			install("superset", "acme_neon"),
		];
		expect(await approved()).toBeNull();
	});

	test("is nothing when the connection is another person's", async () => {
		installs = [
			install(ORGANIZATION, "acme_neon", ORG),
			install("superset", "neon_mcp"),
		];
		connection = { ...connection, connectedByUserId: "someone-else" };
		expect(await approved()).toBeNull();
	});
});
