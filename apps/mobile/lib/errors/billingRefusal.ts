import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { formatDateTime } from "@superset/i18n/format";
import {
	type BillingRefusalKey,
	billingRefusalKey,
} from "./billingRefusalKeys";

export interface BillingRefusal {
	title: string;
	message: string;
}

const NOT_INCLUDED_TITLE = msg({ message: "Not included in your plan" });

const TITLE: Record<BillingRefusalKey, MessageDescriptor> = {
	"serverError.cloudWorkspace.cloudNeedsPaidPlan": NOT_INCLUDED_TITLE,
	"serverError.cloudWorkspace.cloudSandboxesAreInternalOnly":
		NOT_INCLUDED_TITLE,
	"serverError.cloudWorkspace.usageLimitReached": msg({
		message: "Cloud usage limit reached",
	}),
	"serverError.environment.notIncluded": NOT_INCLUDED_TITLE,
	"serverError.environment.limitReached": msg({
		message: "Environment limit reached",
	}),
};

const NOT_INCLUDED = msg({
	message: "Cloud workspaces are not included in your plan.",
});

const COPY: Record<BillingRefusalKey, MessageDescriptor> = {
	"serverError.cloudWorkspace.cloudNeedsPaidPlan": NOT_INCLUDED,
	"serverError.cloudWorkspace.cloudSandboxesAreInternalOnly": NOT_INCLUDED,
	"serverError.cloudWorkspace.usageLimitReached": msg({
		message: "Cloud usage is used up for this period.",
	}),
	"serverError.environment.notIncluded": msg({
		message: "Cloud environments are not included in your plan.",
	}),
	"serverError.environment.limitReached": msg({
		message: "Your organization reached its environment limit.",
	}),
};

const RESET_FORMAT: Intl.DateTimeFormatOptions = {
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
};

/** Servers older than the `resetsAt` param send none. */
function allowanceResetsAt(error: unknown): Date | null {
	const resetsAt = (
		error as { data?: { i18nParams?: { resetsAt?: unknown } | null } | null }
	)?.data?.i18nParams?.resetsAt;
	if (typeof resetsAt !== "string") return null;
	const date = new Date(resetsAt);
	return Number.isNaN(date.getTime()) ? null : date;
}

function message(key: BillingRefusalKey, error: unknown): string {
	const resetsAt =
		key === "serverError.cloudWorkspace.usageLimitReached"
			? allowanceResetsAt(error)
			: null;
	if (!resetsAt) return i18n._(COPY[key]);
	const date = formatDateTime(resetsAt, RESET_FORMAT);
	return i18n._(
		msg({
			message: `Cloud workspaces can't start until the allowance resets on ${date}.`,
		}),
	);
}

export function billingRefusal(error: unknown): BillingRefusal | null {
	const key = billingRefusalKey(error);
	return key
		? { title: i18n._(TITLE[key]), message: message(key, error) }
		: null;
}

export function billingRefusalCopy(error: unknown): string | null {
	return billingRefusal(error)?.message ?? null;
}
