import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import * as dbUtils from "@superset/db/utils";
import { stub } from "../../../test/stub";
import * as analytics from "../../lib/analytics";
import * as crypto from "../plugins/crypto";

let live = true;
let updates: Array<Record<string, unknown>> = [];
let events: Array<{ event: string; properties: Record<string, unknown> }> = [];
let order: string[] = [];

const ROW = {
	connector: "google",
	connectedByUserId: "user-1",
	organizationId: "org-1",
	authMethod: "oauth2",
	oauthClientId: null,
	tokenExpiresAt: null,
	createdAt: new Date(Date.now() - 3 * 24 * 3600_000),
};

const update = () => ({
	set: (values: Record<string, unknown>) => {
		updates.push(values);
		return {
			where: () =>
				Object.assign(Promise.resolve(undefined), {
					returning: () => Promise.resolve(live ? [ROW] : []),
				}),
		};
	},
});

const tx = {
	update,
	select: () => ({
		from: () => ({
			where: () => ({
				limit: () =>
					Promise.resolve([
						{
							accessToken: "access",
							refreshToken: "refresh",
							tokenExpiresAt: new Date(0),
							disconnectedAt: null,
							state: null,
						},
					]),
			}),
		}),
	}),
};

stub(db, { update });

stub(dbUtils, {
	withConnectionLock: async (
		_connectionId: string,
		fn: (transaction: typeof tx) => Promise<unknown>,
	) => {
		const result = await fn(tx);
		order.push("committed");
		return result;
	},
});

stub(crypto, {
	decryptSecret: (value: string) => Promise.resolve(value),
	decryptOptional: (value: string | null) => Promise.resolve(value),
});

stub(analytics.posthog, {
	capture: (event: (typeof events)[number]) => {
		events.push(event);
		order.push(event.event);
	},
	flush: async () => {},
});

const { markDisconnected, withRefreshedToken } = await import(
	"./token-refresh"
);

beforeEach(() => {
	live = true;
	updates = [];
	events = [];
	order = [];
});

describe("withRefreshedToken", () => {
	test("reports a revoked grant after the lock transaction commits", async () => {
		await expect(
			withRefreshedToken("conn-1", {
				exchange: async () => ({ revoked: "invalid_grant" }),
			}),
		).resolves.toEqual({ disconnected: true });

		expect(order).toEqual(["committed", "plugin_disconnected"]);
		expect(events[0]?.properties).toMatchObject({ reason: "invalid_grant" });
	});
});

describe("markDisconnected", () => {
	test("reports a live connection it disconnects", async () => {
		await markDisconnected("conn-1", "invalid_grant");

		expect(updates).toHaveLength(1);
		expect(events).toMatchObject([
			{
				event: "plugin_disconnected",
				properties: {
					connector: "google",
					reason: "invalid_grant",
					connection_age_days: 3,
				},
			},
		]);
	});

	test("marks one already disconnected again without reporting it twice", async () => {
		live = false;

		await markDisconnected("conn-1", "sync_suspended");

		expect(updates).toHaveLength(2);
		expect(updates[1]).toMatchObject({ disconnectReason: "sync_suspended" });
		expect(events).toHaveLength(0);
	});
});
