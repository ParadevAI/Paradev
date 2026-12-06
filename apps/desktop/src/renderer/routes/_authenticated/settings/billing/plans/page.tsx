import { createFileRoute } from "@tanstack/react-router";
import { Redirect } from "renderer/components/Redirect";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";
import {
	getMatchingItemsForSection,
	SETTING_ITEM_ID,
} from "../../utils/settings-search";
import { PlansOverview } from "./components/PlansOverview";

export const Route = createFileRoute("/_authenticated/settings/billing/plans/")(
	{
		component: PlansPage,
	},
);

function PlansPage() {
	const searchQuery = useSettingsSearchQuery();
	const matchesPlans =
		!searchQuery ||
		getMatchingItemsForSection(searchQuery, "billing").some(
			(item) => item.id === SETTING_ITEM_ID.BILLING_PLANS,
		);

	if (!matchesPlans) return <Redirect to="/settings/billing" replace />;
	return <PlansOverview />;
}
