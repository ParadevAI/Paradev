import { beforeAll, expect, test } from "bun:test";
import { i18n } from "@superset/i18n";
import { formatDateTime } from "@superset/i18n/format";
import { billingRefusal } from "./billingRefusal";

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));

const USAGE_LIMIT = "serverError.cloudWorkspace.usageLimitReached";

function refusal(i18nKey: string, i18nParams?: Record<string, unknown>) {
	return { data: { i18nKey, i18nParams } };
}

test("a usage limit refusal says when the allowance resets", () => {
	const resetsAt = "2026-12-19T22:52:33.000Z";
	const told = billingRefusal(refusal(USAGE_LIMIT, { next: "buy", resetsAt }));
	const expectedReset = formatDateTime(new Date(resetsAt), {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
	expect(told?.title).toBe("Cloud usage limit reached");
	expect(told?.message).toBe(
		`Cloud workspaces can't start until the allowance resets on ${expectedReset}.`,
	);
});

test("a usage limit refusal from a server that sends no reset time says only that usage is used up", () => {
	for (const params of [{ next: "buy" }, { resetsAt: "soon" }, undefined]) {
		expect(billingRefusal(refusal(USAGE_LIMIT, params))?.message).toBe(
			"Cloud usage is used up for this period.",
		);
	}
});

test("an error that is not a billing refusal has no refusal copy", () => {
	expect(billingRefusal(new Error("boom"))).toBeNull();
	expect(billingRefusal(refusal("serverError.common.other"))).toBeNull();
});
