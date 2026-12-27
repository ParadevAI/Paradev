import { createFileRoute } from "@tanstack/react-router";
import { PlansOverview } from "./components/PlansOverview";

export const Route = createFileRoute("/_authenticated/settings/billing/plans/")(
	{
		component: PlansOverview,
	},
);
