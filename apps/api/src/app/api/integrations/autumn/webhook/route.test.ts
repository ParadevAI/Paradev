import { beforeEach, describe, expect, test } from "bun:test";
import * as billing from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { Webhook } from "svix";
import { stub } from "../../../../../../test/stub";

const ORGANIZATION_ID = "6a1f8f0e-3c2b-4d5e-9f10-111213141516";

let synced: string[] = [];
let emailedTo: string[] = [];
let redisKeys = new Map<string, string>();

function upstashCommand(command: unknown[]): unknown {
	const [name, key, value, ...options] = command.map(String);
	if (name === "set") {
		if (options.includes("nx") && redisKeys.has(key as string)) return null;
		redisKeys.set(key as string, value as string);
		return "OK";
	}
	if (name === "del") return redisKeys.delete(key as string) ? 1 : 0;
	throw new Error(`Unexpected Redis command ${name}`);
}

async function fakeFetch(input: string | URL | Request, init?: RequestInit) {
	const url = String(input instanceof Request ? input.url : input);
	const body = JSON.parse(String(init?.body ?? "null"));
	if (url.startsWith("https://kv.test")) {
		const encode = (result: unknown) => ({
			result:
				typeof result === "string"
					? Buffer.from(result).toString("base64")
					: result,
		});
		return Response.json(
			url.endsWith("/pipeline")
				? (body as unknown[][]).map((command) =>
						encode(upstashCommand(command)),
					)
				: encode(upstashCommand(body)),
		);
	}
	if (url === "https://api.resend.com/emails/batch") {
		for (const email of body) emailedTo.push(...[email.to].flat());
		return Response.json({ data: [{ id: "email_1" }] });
	}
	throw new Error(`Unexpected fetch ${url}`);
}

stub(globalThis, { fetch: fakeFetch });
stub(billing, {
	syncOrganizationSubscription: async (organizationId: string) => {
		synced.push(organizationId);
	},
	getOrganizationBillingRecipients: async () => [
		{ id: "u1", name: "Ada", email: "owner@example.com", role: "owner" },
		{ id: "u2", name: null, email: "admin@example.com", role: "admin" },
	],
	organizationBilling: async () => ({ cloudUsage: null }),
});
stub(db.query.organizations, {
	findFirst: async () => ({ id: ORGANIZATION_ID, name: "Acme" }),
});

const { POST } = await import("./route");

const SECRET = process.env.AUTUMN_WEBHOOK_SECRET as string;

const PLANS_UPDATED = {
	type: "billing.updated",
	data: {
		object: "billing.updated",
		customer_id: ORGANIZATION_ID,
		plan_changes: [
			{
				action: "activated",
				subscription: {
					plan_id: "pro",
					status: "active",
					past_due: false,
					started_at: 1761840000000,
					canceled_at: null,
					expires_at: null,
					trial_ends_at: null,
					current_period_start: 1761840000000,
					current_period_end: 1764432000000,
				},
				previous_attributes: null,
				item_changes: [],
			},
		],
		tags: [],
	},
};

function autoTopupFailed(reason: string) {
	return {
		type: "billing.auto_topup_failed",
		data: {
			customer_id: ORGANIZATION_ID,
			feature_id: "box_gb_minutes",
			reason,
			quantity: 6000,
			threshold: 600,
			balance: 400,
			invoice_mode: false,
			message: "Card declined: the bank declined it.",
			resolution:
				"Ask the customer to contact their bank or add a different card.",
			retry_at: null,
			error: {
				code: "card_declined",
				decline_code: "generic_decline",
				message: "Your card was declined.",
				type: "card_error",
			},
		},
	};
}

let messageCount = 0;

function signed(payload: unknown, secret = SECRET): Request {
	const body = JSON.stringify(payload);
	const id = `msg_test_${++messageCount}`;
	const timestamp = new Date();
	const signature = new Webhook(secret).sign(id, timestamp, body);
	return new Request("https://api.test/api/integrations/autumn/webhook", {
		method: "POST",
		body,
		headers: {
			"svix-id": id,
			"svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
			"svix-signature": signature,
		},
	});
}

beforeEach(() => {
	synced = [];
	emailedTo = [];
	redisKeys = new Map();
});

describe("Autumn webhook", () => {
	test("a signed billing.updated in Autumn's documented shape syncs that organization", async () => {
		const response = await POST(signed(PLANS_UPDATED));
		expect(response.status).toBe(200);
		expect(synced).toEqual([PLANS_UPDATED.data.customer_id]);
	});

	test("a payload signed with another secret is rejected", async () => {
		const response = await POST(
			signed(PLANS_UPDATED, "whsec_b3RoZXItc2VjcmV0LXZhbHVl"),
		);
		expect(response.status).toBe(401);
		expect(synced).toEqual([]);
	});

	test("events that do not change plans are acknowledged without a sync", async () => {
		const response = await POST(
			signed({
				type: "balances.limit_reached",
				data: { customer_id: PLANS_UPDATED.data.customer_id },
			}),
		);
		expect(response.status).toBe(200);
		expect(synced).toEqual([]);
	});

	test("a declined auto top-up of cloud credits emails the billing recipients", async () => {
		const response = await POST(signed(autoTopupFailed("charge_failed")));
		expect(response.status).toBe(200);
		expect(emailedTo).toEqual(["owner@example.com", "admin@example.com"]);
	});

	test("an internal auto top-up failure is not emailed", async () => {
		const response = await POST(signed(autoTopupFailed("lock_contention")));
		expect(response.status).toBe(200);
		expect(emailedTo).toEqual([]);
	});

	test("repeated failures email once until a top-up succeeds", async () => {
		await POST(signed(autoTopupFailed("missing_payment_method")));
		await POST(signed(autoTopupFailed("missing_payment_method")));
		await POST(signed(autoTopupFailed("charge_failed")));
		expect(emailedTo).toHaveLength(2);

		await POST(
			signed({
				type: "billing.auto_topup_succeeded",
				data: { customer_id: ORGANIZATION_ID, feature_id: "box_gb_minutes" },
			}),
		);
		await POST(signed(autoTopupFailed("charge_failed")));
		expect(emailedTo).toHaveLength(4);
	});
});
