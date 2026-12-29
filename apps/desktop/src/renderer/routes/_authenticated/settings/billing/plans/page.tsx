import { createFileRoute } from "@tanstack/react-router";
import { PlansOverview } from "./components/PlansOverview";

export const Route = createFileRoute("/_authenticated/settings/billing/plans/")(
	{
		validateSearch: (
			search: Record<string, unknown>,
		): { highlight?: "team" } => ({
			highlight: search.highlight === "team" ? "team" : undefined,
		}),
		component: PlansOverview,
	},
);
