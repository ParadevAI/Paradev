import * as Sentry from "@sentry/nextjs";
import {
	creditsUsdOf,
	getOrganizationBillingRecipients,
	organizationBilling,
	syncOrganizationSubscription,
} from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { organizations } from "@superset/db/schema/auth";
import {
	AutoTopupFailedEmail,
	type AutoTopupFailureReason,
} from "@superset/email/emails/billing/auto-topup-failed";
import { NOREPLY_FROM } from "@superset/email/sender";
import { formatCurrency } from "@superset/i18n/format";
import {
	BOX_GB_MINUTES_FEATURE_ID,
	PLAN_PRICE_CURRENCY,
} from "@superset/shared/billing";
import { SANDBOX_TELEMETRY_KEYS } from "@superset/shared/sandbox/contract";
import { Redis } from "@upstash/redis";
import { eq } from "drizzle-orm";
import { Resend } from "resend";
import { Webhook } from "svix";
import { env } from "@/env";

export const dynamic = "force-dynamic";

const webhook = new Webhook(env.AUTUMN_WEBHOOK_SECRET);
const resend = new Resend(env.RESEND_API_KEY);
const redis = new Redis({
	url: env.KV_REST_API_URL,
	token: env.KV_REST_API_TOKEN,
});
const PLAN_CHANGE_EVENTS = new Set([
	"billing.updated",
	"customer.products.updated",
]);
const EMAILED_REASONS = new Set<string>([
	"charge_failed",
	"missing_payment_method",
	"payment_method_not_supported",
	"suspended_after_failures",
] satisfies AutoTopupFailureReason[]);
const NOTICE_TTL_SECONDS = 30 * 24 * 60 * 60;

type AutumnEvent = {
	type?: string;
	data?: { customer_id?: string; feature_id?: string; reason?: string };
};

function noticeKey(organizationId: string) {
	return `autumn:auto-topup-failed-notice:${organizationId}`;
}

function logTopupFailure(
	organizationId: string,
	reason: string,
	outcome: "emailed" | "already_emailed" | "not_emailed",
) {
	Sentry.logger[outcome === "not_emailed" ? "warn" : "info"](
		"billing.auto_topup_failed",
		{
			"log.source": "control",
			[SANDBOX_TELEMETRY_KEYS.organizationId]: organizationId,
			reason,
			outcome,
		},
	);
}

async function notifyAutoTopupFailed(
	organizationId: string,
	reason: AutoTopupFailureReason,
) {
	const organization = await db.query.organizations.findFirst({
		where: eq(organizations.id, organizationId),
	});
	if (!organization) return;
	const [recipients, billing] = await Promise.all([
		getOrganizationBillingRecipients(organizationId),
		organizationBilling(organizationId),
	]);
	const amountUsd =
		billing.cloudUsage &&
		creditsUsdOf(billing.cloudUsage)?.autoTopup?.amountUsd;
	const billingUrl = new URL("/settings/billing", env.NEXT_PUBLIC_WEB_URL);
	billingUrl.searchParams.set("organization", organizationId);

	const claimed = await redis.set(noticeKey(organizationId), reason, {
		nx: true,
		ex: NOTICE_TTL_SECONDS,
	});
	if (claimed !== "OK") {
		logTopupFailure(organizationId, reason, "already_emailed");
		return;
	}
	try {
		const { error } = await resend.batch.send(
			recipients.map((recipient) => ({
				from: NOREPLY_FROM,
				to: recipient.email,
				subject: `Credit top-up failed for ${organization.name}`,
				react: AutoTopupFailedEmail({
					recipientName: recipient.name,
					organizationName: organization.name,
					reason,
					amount:
						amountUsd == null
							? null
							: formatCurrency(amountUsd, PLAN_PRICE_CURRENCY),
					billingUrl: billingUrl.toString(),
				}),
			})),
		);
		if (error) throw new Error(error.message);
	} catch (error) {
		await redis.del(noticeKey(organizationId));
		throw error;
	}
	logTopupFailure(organizationId, reason, "emailed");
}

export async function POST(request: Request): Promise<Response> {
	const body = await request.text();
	try {
		webhook.verify(body, Object.fromEntries(request.headers));
	} catch {
		return Response.json({ error: "Invalid signature" }, { status: 401 });
	}
	const event = JSON.parse(body) as AutumnEvent;
	const customerId = event.data?.customer_id;
	if (!event.type || !customerId) return Response.json({ ok: true });

	if (PLAN_CHANGE_EVENTS.has(event.type)) {
		await syncOrganizationSubscription(customerId);
		return Response.json({ ok: true, synced: customerId });
	}

	if (event.data?.feature_id !== BOX_GB_MINUTES_FEATURE_ID) {
		return Response.json({ ok: true });
	}

	if (event.type === "billing.auto_topup_succeeded") {
		await redis.del(noticeKey(customerId));
		return Response.json({ ok: true });
	}

	if (event.type === "billing.auto_topup_failed") {
		const reason = event.data.reason ?? "unknown";
		if (!EMAILED_REASONS.has(reason)) {
			logTopupFailure(customerId, reason, "not_emailed");
			return Response.json({ ok: true });
		}
		await notifyAutoTopupFailed(customerId, reason as AutoTopupFailureReason);
	}
	return Response.json({ ok: true });
}
