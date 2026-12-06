import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { Redirect } from "renderer/components/Redirect";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";
import {
	getMatchingItemsForSection,
	SETTING_ITEM_ID,
} from "../utils/settings-search";
import { BillingOverview } from "./components/BillingOverview";

export const Route = createFileRoute("/_authenticated/settings/billing/")({
	component: BillingPage,
});

function BillingPage() {
	const searchQuery = useSettingsSearchQuery();

	const visibleItems = useMemo(() => {
		if (!searchQuery) return null;
		return getMatchingItemsForSection(searchQuery, "billing").map(
			(item) => item.id,
		);
	}, [searchQuery]);

	if (
		visibleItems?.length === 1 &&
		visibleItems[0] === SETTING_ITEM_ID.BILLING_PLANS
	) {
		return <Redirect to="/settings/billing/plans" replace />;
	}
	return <BillingOverview visibleItems={visibleItems} />;
}
