import {
	AUTOMATIONS_REQUIRED_PLAN,
	planAllowsAutomations,
} from "@superset/shared/billing";
import { organizationPlan } from "../../../../../lib/billing/plan";
import { planRequiredError } from "../../../../../trpc";

export async function assertPlan(organizationId: string) {
	if (planAllowsAutomations(await organizationPlan(organizationId))) return;
	throw planRequiredError({
		message: "Automations require the Pro plan.",
		i18nKey: "serverError.automation.automationsRequireThePro",
		requiredPlan: AUTOMATIONS_REQUIRED_PLAN,
	});
}
