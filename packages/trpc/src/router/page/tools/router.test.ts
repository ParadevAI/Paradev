import { beforeEach, expect, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import { stub } from "../../../../test/stub";
import * as orgMembership from "../../integration/utils";
import * as pluginConnections from "../../plugins/connections";

const USER_ID = "viewer-1";
const PAGE_ID = "00000000-0000-4000-8000-000000000001";
const CONNECTION_ID = "00000000-0000-4000-8000-000000000002";

let marketplaces: string[] = [];
let saved: unknown;

stub(orgMembership, { verifyOrgMembership: async () => ({}) });
stub(pluginConnections, {
	installedPlugin: async (_userId: string, plugin: string) => {
		const [marketplace, ...others] = marketplaces;
		if (others.length) {
			throw new pluginConnections.AmbiguousPluginError(plugin, marketplaces);
		}
		return marketplace
			? { marketplace, manifest: { name: plugin, version: "1.0.0" } }
			: null;
	},
});
stub(db, {
	select: () => ({
		from: () => ({
			where: () => ({
				limit: async () => [{ id: PAGE_ID, createdByUserId: USER_ID }],
			}),
		}),
	}),
});
stub(dbWs, {
	transaction: (run: (tx: unknown) => unknown) =>
		run({
			insert: () => ({
				values: () => ({
					onConflictDoUpdate: async ({ set }: { set: unknown }) => {
						saved = set;
					},
				}),
			}),
		}),
});

const { pageToolRouter } = await import("./router");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const caller = createCallerFactory(createTRPCRouter(pageToolRouter))(
	createTRPCContext({
		session: {
			user: { id: USER_ID, email: "viewer@example.test" },
			session: { activeOrganizationId: "org-1" },
		} as never,
		auth: {} as never,
		headers: new Headers(),
	}),
);

beforeEach(() => {
	saved = undefined;
});

const grant = async (marketplace?: string) => {
	await caller.grantTool({
		pageId: PAGE_ID,
		plugin: "neon",
		marketplace,
		connectionId: CONNECTION_ID,
	});
	return saved;
};

test("an approval records the plugin that the prompt described", async () => {
	marketplaces = ["superset"];
	expect(await grant("organization-org-1")).toEqual({
		connectionId: CONNECTION_ID,
		marketplace: "organization-org-1",
	});
});

test("an approval from a released client records the one plugin the viewer runs", async () => {
	marketplaces = ["organization-org-1"];
	expect(await grant()).toEqual({
		connectionId: CONNECTION_ID,
		marketplace: "organization-org-1",
	});
});

test("an approval from a released client records Paradev's plugin when none is enabled", async () => {
	marketplaces = [];
	expect(await grant()).toEqual({
		connectionId: CONNECTION_ID,
		marketplace: "superset",
	});
});

test("a new account keeps the recorded marketplace when two plugins have the name", async () => {
	marketplaces = ["organization-org-1", "superset"];
	expect(await grant()).toEqual({
		connectionId: CONNECTION_ID,
		marketplace: undefined,
	});
});
