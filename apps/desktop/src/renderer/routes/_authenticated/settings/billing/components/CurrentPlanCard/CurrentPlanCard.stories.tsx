import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@superset/ui/button";
import { fn } from "storybook/test";
import { RestorePlanButton } from "../RestorePlanButton";
import { CurrentPlanCard } from "./CurrentPlanCard";

const meta = {
	component: CurrentPlanCard,
	args: {
		currentPlan: "pro",
		planName: "Team",
		periodEnd: new Date("2026-12-01T12:00:00Z"),
		children: (
			<Button variant="outline" size="sm">
				Change plan
			</Button>
		),
	},
	decorators: [
		(Story) => (
			<div className="max-w-4xl bg-background p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CurrentPlanCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChangePlan: Story = {};
export const FreeChangePlan: Story = {
	args: { currentPlan: "free", planName: null, periodEnd: null },
};
export const SetToCancel: Story = {
	args: {
		cancelAt: new Date("2026-12-01T12:00:00Z"),
		children: (
			<RestorePlanButton
				keepPlanName={null}
				isRestoring={false}
				onRestore={fn()}
			/>
		),
	},
};
export const Enterprise: Story = {
	args: { currentPlan: "enterprise", planName: null, children: null },
};
