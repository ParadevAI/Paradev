import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { organizations } from "@superset/db/schema/auth";
import {
	AUTO_TOPUP_FAILURE_TEXT,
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
import { eq } from "drizzle-orm";
import { env } from "../../env";
import { getOrganizationBillingRecipients } from "../../utils/billing";
import { resend } from "../resend";
import { creditsUsdOf } from "./autumn/cloud-usage";
import { organizationBilling } from "./autumn/plan-state";
import { billingRedis } from "./autumn/redis";

const NOTICE_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface AutumnBillingEvent {
	type?: string;
	data?: { customer_id?: string; feature_id?: string; reason?: string };
}

function noticeKey(organizationId: string) {
	return `autumn:auto-topup-failed-notice:${organizationId}`;
}

function isEmailedReason(reason: string): reason is AutoTopupFailureReason {
	return Object.hasOwn(AUTO_TOPUP_FAILURE_TEXT, reason);
}

function logTopupFailure(
	organizationId: string,
	reason: string,
	outcome: "emailed" | "already_emailed" | "not_emailed",
) {
	Sentry.logger.info("billing.auto_topup_failed", {
		"log.source": "control",
		[SANDBOX_TELEMETRY_KEYS.organizationId]: organizationId,
		reason,
		outcome,
	});
}

async function sendAutoTopupFailedEmail(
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
}

/**
 * Autumn sends `billing.auto_topup_failed` again on every usage event while a
 * top-up cannot run, so one notice per organization is claimed until a top-up
 * succeeds.
 */
export async function handleAutumnBillingEvent(
	event: AutumnBillingEvent,
): Promise<void> {
	const organizationId = event.data?.customer_id;
	if (!organizationId || event.data?.feature_id !== BOX_GB_MINUTES_FEATURE_ID) {
		return;
	}

	if (event.type === "billing.auto_topup_succeeded") {
		await billingRedis.del(noticeKey(organizationId));
		return;
	}
	if (event.type !== "billing.auto_topup_failed") return;

	const reason = event.data.reason ?? "unknown";
	if (!isEmailedReason(reason)) {
		logTopupFailure(organizationId, reason, "not_emailed");
		return;
	}
	const claimed = await billingRedis.set(noticeKey(organizationId), reason, {
		nx: true,
		ex: NOTICE_TTL_SECONDS,
	});
	if (claimed !== "OK") {
		logTopupFailure(organizationId, reason, "already_emailed");
		return;
	}
	try {
		await sendAutoTopupFailedEmail(organizationId, reason);
	} catch (error) {
		await billingRedis.del(noticeKey(organizationId));
		throw error;
	}
	logTopupFailure(organizationId, reason, "emailed");
}
