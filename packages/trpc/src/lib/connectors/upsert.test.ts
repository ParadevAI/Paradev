import { beforeEach, describe, expect, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as takeBack from "../../router/chats/lentPlugins/takeBack";
import * as crypto from "../../router/plugins/crypto";
import * as owner from "../lock-credential-owner";
import * as triggerPins from "./trigger-pins";

// The conflict check answers with a live row in another organization.
let otherOrgRows = [{ email: "owner@other.test", organizationId: "org-other" }];
const selectChain = {
	from: () => selectChain,
	innerJoin: () => selectChain,
	where: () => selectChain,
	limit: () => Promise.resolve(otherOrgRows),
};

let liveRow: Record<string, unknown> | null = null;
let installs: Array<Record<string, unknown>> = [];
const txSelectChain = {
	from: () => txSelectChain,
	leftJoin: () => txSelectChain,
	where: () =>
		Object.assign(Promise.resolve(installs), {
			for: () => Promise.resolve(liveRow ? [liveRow] : []),
		}),
};

let updateSet: Record<string, unknown> = {};
let inserted = true;
let deletedGrantParams: unknown[][] = [];
const insertChain = {
	values: () => insertChain,
	onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => {
		updateSet = set;
		return insertChain;
	},
	returning: () => Promise.resolve([{ id: "conn-new", inserted }]),
};

const dialect = new PgDialect();

beforeEach(() => {
	inserted = true;
	deletedGrantParams = [];
	installs = [];
});

const installOf = (
	pluginName: string,
	connector: string,
	organizationId: string | null = null,
) => ({
	pluginName,
	marketplace: "acme",
	organizationId,
	manifest: { extensions: { superset: { connector: { slug: connector } } } },
});

stub(owner, { lockCredentialOwner: async () => {} });
stub(db, { select: () => selectChain });
stub(dbWs, {
	transaction: (run: (tx: unknown) => unknown) =>
		run({
			insert: () => insertChain,
			select: () => txSelectChain,
			delete: () => ({
				where: (condition: SQL) => {
					deletedGrantParams.push(dialect.sqlToQuery(condition).params);
					return Promise.resolve();
				},
			}),
		}),
});
stub(takeBack, { takeBackLostPlugins: () => Promise.resolve() });
stub(crypto, {
	encryptSecret: (value: string) => Promise.resolve(value),
	encryptOptional: (value: string | null | undefined) =>
		Promise.resolve(value ?? null),
	decryptSecret: (value: string) => Promise.resolve(value),
	decryptOptional: (value: string | null | undefined) =>
		Promise.resolve(value ?? null),
});
stub(triggerPins, {
	liveConnectionIds: () => Promise.resolve([]),
	pinTriggersToExistingAccount: () => Promise.resolve(),
});

const { requireConnector } = await import("./index");
const { upsertConnection } = await import("./upsert");

function connect(slug: string) {
	return upsertConnection({
		connector: requireConnector(slug),
		slug,
		authMethod: "oauth2",
		organizationId: "org-mine",
		userId: "user-1",
		tokens: {
			accessToken: "token",
			refreshToken: null,
			expiresAt: null,
			scopes: null,
			stored: {},
			raw: {},
		},
		identity: {
			account: { id: "shared-workspace", label: null },
			user: { id: "external-user-1", label: null },
		},
	});
}

describe("upsertConnection across organizations", () => {
	test("connects a Notion workspace that another organization also connected", async () => {
		expect(await connect("notion_mcp")).toEqual({
			connectionId: "conn-new",
			isReconnect: false,
		});
	});

	test("refuses a Slack workspace that another organization connected", async () => {
		expect(await connect("slack")).toEqual({
			conflict: {
				ownerEmail: "owner@other.test",
				ownerOrganizationId: "org-other",
			},
		});
	});
});

describe("upsertConnection over a Slack plugin connection", () => {
	test("a web connect keeps the member's user token and replaces a bot token", async () => {
		otherOrgRows = [];
		const webConnect = () =>
			upsertConnection({
				connector: requireConnector("slack"),
				slug: "slack",
				authMethod: "oauth2",
				organizationId: "org-mine",
				userId: "user-1",
				tokens: {
					accessToken: "xoxb-new",
					refreshToken: null,
					expiresAt: null,
					scopes: null,
					stored: { bot_token: "xoxb-new" },
					raw: {},
				},
				identity: {
					account: { id: "workspace-1", label: null },
					user: { id: "external-user-1", label: null },
				},
				keepAccessToken: (current) =>
					current.accessToken !== current.config.bot_token,
			});

		liveRow = {
			accessToken: "xoxp-user",
			refreshToken: null,
			tokenExpiresAt: null,
			config: { bot_token: "xoxb-old", granted_at: "7" },
		};
		await webConnect();
		expect(updateSet.accessToken).toBe("xoxp-user");
		expect(updateSet.authMethod).toBeUndefined();
		expect(updateSet.config).toEqual({
			bot_token: "xoxb-new",
			granted_at: "7",
		});

		liveRow = { ...liveRow, accessToken: "xoxb-old" };
		await webConnect();
		expect(updateSet.accessToken).toBe("xoxb-new");
	});
});

describe("upsertConnection over a connection made with another method", () => {
	test("an OAuth reconnect over an API key row stores oauth2 with its tokens, so refresh runs", async () => {
		otherOrgRows = [];
		liveRow = null;

		await upsertConnection({
			connector: requireConnector("cloudflare_mcp"),
			slug: "cloudflare_mcp",
			authMethod: "oauth2",
			organizationId: "org-mine",
			userId: "user-1",
			tokens: {
				accessToken: "oauth-access",
				refreshToken: "oauth-refresh",
				expiresAt: new Date("2026-12-16T11:00:00Z"),
				scopes: null,
				stored: {},
				raw: {},
			},
			identity: {
				account: { id: "user:0123abcd", label: "h@tegon.ai" },
				user: { id: "user:0123abcd", label: "h@tegon.ai" },
			},
		});

		expect(updateSet.authMethod).toBe("oauth2");
		expect(updateSet.accessToken).toBe("oauth-access");
		expect(updateSet.refreshToken).toBe("oauth-refresh");
	});
});

describe("upsertConnection over a reconnect", () => {
	test("records when the login was granted", async () => {
		const before = Date.now();
		await connect("notion_mcp");
		const { granted_at } = updateSet.config as { granted_at: string };
		expect(Number(granted_at)).toBeGreaterThanOrEqual(before);
	});

	test("drops the user's page grants pinned to a row whose identity cannot tell accounts apart", async () => {
		inserted = false;
		await connect("tavily_mcp");
		expect(deletedGrantParams).toEqual([["user-1", "conn-new"]]);
	});

	test("also drops the user's unbound page grants for plugins on that connector, in this organization", async () => {
		inserted = false;
		installs = [
			installOf("tavily", "tavily_mcp"),
			installOf("notes", "notion_mcp"),
		];
		await connect("tavily_mcp");
		expect(deletedGrantParams).toEqual([
			["user-1", "conn-new", "tavily", "org-mine"],
		]);
	});

	test("keeps unbound page grants for a plugin that uses another organization's connection", async () => {
		inserted = false;
		installs = [
			installOf("tavily", "tavily_mcp", "org-mine"),
			installOf("tavily-elsewhere", "tavily_mcp", "org-other"),
		];
		await connect("tavily_mcp");
		expect(deletedGrantParams).toEqual([
			["user-1", "conn-new", "tavily", "org-mine"],
		]);
	});

	test("keeps page grants when the identity names the account", async () => {
		inserted = false;
		await connect("notion_mcp");
		expect(deletedGrantParams).toEqual([]);
	});
});
