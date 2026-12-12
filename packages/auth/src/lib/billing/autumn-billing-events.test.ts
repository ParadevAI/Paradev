import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { db } from "@superset/db/client";
import * as recipients from "../../utils/billing";
import { resend } from "../resend";
import type { OrganizationBilling } from "./autumn/billing-state";
import * as planState from "./autumn/plan-state";
import { handleAutumnBillingEvent } from "./autumn-billing-events";

const ORGANIZATION_ID = "org-topup";

let redisKeys: Map<string, unknown>;
let emailedTo: string[];
let organizationReads: number;
let spies: Array<{ mockRestore(): void }> = [];
const realOrganizations = db.query.organizations;

function upstash([command, key, value, ...options]: string[]) {
	if (command === "set") {
		if (options.includes("nx") && redisKeys.has(key as string)) {
			return { result: null };
		}
		redisKeys.set(key as string, value);
		return { result: btoa("OK") };
	}
	if (command === "del")
		return { result: redisKeys.delete(key as string) ? 1 : 0 };
	throw new Error(`Unexpected Redis command ${command}`);
}

beforeEach(() => {
	redisKeys = new Map();
	emailedTo = [];
	organizationReads = 0;
	Reflect.set(db.query, "organizations", {
		findFirst: async () => {
			organizationReads++;
			return { id: ORGANIZATION_ID, name: "Acme" };
		},
	});
	spies = [
		spyOn(globalThis, "fetch").mockImplementation((async (
			_input: string | URL | Request,
			init?: RequestInit,
		) => {
			const commands = JSON.parse(String(init?.body)) as string[][];
			return Response.json(commands.map((command) => upstash(command)));
		}) as typeof fetch),
		spyOn(recipients, "getOrganizationBillingRecipients").mockResolvedValue([
			{ id: "u1", name: "Ada", email: "owner@example.com", role: "owner" },
			{ id: "u2", name: "Grace", email: "admin@example.com", role: "admin" },
		]),
		spyOn(planState, "organizationBilling").mockResolvedValue({
			cloudUsage: null,
		} as OrganizationBilling),
		spyOn(resend.batch, "send").mockImplementation((async (
			emails: Array<{ to: string }>,
		) => {
			emailedTo.push(...emails.map((email) => email.to));
			return { data: { data: [] }, error: null };
		}) as never),
	];
});

afterEach(() => {
	for (const spy of spies) spy.mockRestore();
	Reflect.set(db.query, "organizations", realOrganizations);
});

function topup(type: string, reason?: string) {
	return {
		type,
		data: {
			customer_id: ORGANIZATION_ID,
			feature_id: "box_gb_minutes",
			reason,
		},
	};
}

test("a declined auto top-up of cloud credits emails the billing recipients", async () => {
	await handleAutumnBillingEvent(
		topup("billing.auto_topup_failed", "charge_failed"),
	);
	expect(emailedTo).toEqual(["owner@example.com", "admin@example.com"]);
});

test("an internal auto top-up failure is not emailed", async () => {
	await handleAutumnBillingEvent(
		topup("billing.auto_topup_failed", "lock_contention"),
	);
	expect(emailedTo).toEqual([]);
	expect(redisKeys.size).toBe(0);
});

test("repeated failures email once, without reading the organization again, until a top-up succeeds", async () => {
	await handleAutumnBillingEvent(
		topup("billing.auto_topup_failed", "missing_payment_method"),
	);
	await handleAutumnBillingEvent(
		topup("billing.auto_topup_failed", "missing_payment_method"),
	);
	await handleAutumnBillingEvent(
		topup("billing.auto_topup_failed", "charge_failed"),
	);
	expect(emailedTo).toHaveLength(2);
	expect(organizationReads).toBe(1);

	await handleAutumnBillingEvent(topup("billing.auto_topup_succeeded"));
	await handleAutumnBillingEvent(
		topup("billing.auto_topup_failed", "charge_failed"),
	);
	expect(emailedTo).toHaveLength(4);
});
