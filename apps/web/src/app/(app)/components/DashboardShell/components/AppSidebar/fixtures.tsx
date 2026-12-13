import type { Decorator } from "@storybook/react-vite";
import type { AppRouter } from "@superset/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import { Suspense } from "react";
import { FeatureFlagsProvider } from "@/app/(app)/providers/FeatureFlagsProvider";
import { STORY_ORGANIZATION_ID } from "@/lib/storybook/fixtures";

type Outputs = inferRouterOutputs<AppRouter>;

const FLAGS = {
	on: Promise.resolve({ cloudUsage: true }),
	off: Promise.resolve({ cloudUsage: false }),
};

export const withCloudUsageFlag =
	(enabled: boolean): Decorator =>
	(Story) => (
		<FeatureFlagsProvider flags={enabled ? FLAGS.on : FLAGS.off}>
			<Suspense>
				<Story />
			</Suspense>
		</FeatureFlagsProvider>
	);

const organization = (id: string, name: string, slug: string) => ({
	id,
	name,
	slug,
	logo: null,
	createdAt: new Date("2025-03-02T09:00:00.000Z"),
	metadata: null,
});

export const ONE_ORGANIZATION = [
	organization(STORY_ORGANIZATION_ID, "Northwind Labs", "northwind"),
] as unknown as Outputs["user"]["myOrganizations"];

export const TWO_ORGANIZATIONS = [
	...ONE_ORGANIZATION,
	organization("org_birchwood", "Birchwood Health", "birchwood"),
] as unknown as Outputs["user"]["myOrganizations"];

export const TEAM_PLAN = {
	plan: "pro",
	planTier: "team",
} as Outputs["billing"]["activePlan"];

export const FREE_PLAN = {
	plan: "free",
	planTier: "free",
} as Outputs["billing"]["activePlan"];
