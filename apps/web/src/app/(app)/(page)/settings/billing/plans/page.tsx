import { PlansSettings } from "./components/PlansSettings";

export default async function PlansPage({
	searchParams,
}: {
	searchParams: Promise<{
		organization?: string;
		plan?: string;
		interval?: string;
	}>;
}) {
	const { organization, plan, interval } = await searchParams;

	return (
		<PlansSettings
			organizationId={organization}
			selectedPlan={plan}
			yearly={
				interval === "yearly"
					? true
					: interval === "monthly"
						? false
						: undefined
			}
		/>
	);
}
