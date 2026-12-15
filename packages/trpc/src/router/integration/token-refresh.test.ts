import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import * as analytics from "../../lib/analytics";

let live = true;
let updates: Array<Record<string, unknown>> = [];
let events: Array<{ event: string; properties: Record<string, unknown> }> = [];

const ROW = {
	connector: "google",
	connectedByUserId: "user-1",
	organizationId: "org-1",
	authMethod: "oauth2",
	oauthClientId: null,
	tokenExpiresAt: null,
	createdAt: new Date(Date.now() - 3 * 24 * 3600_000),
};

stub(db, {
	update: () => ({
		set: (values: Record<string, unknown>) => {
			updates.push(values);
			return {
				where: () =>
					Object.assign(Promise.resolve(undefined), {
						returning: () => Promise.resolve(live ? [ROW] : []),
					}),
			};
		},
	}),
});

stub(analytics.posthog, {
	capture: (event: (typeof events)[number]) => {
		events.push(event);
	},
	flush: async () => {},
});

const { markDisconnected } = await import("./token-refresh");

beforeEach(() => {
	live = true;
	updates = [];
	events = [];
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
