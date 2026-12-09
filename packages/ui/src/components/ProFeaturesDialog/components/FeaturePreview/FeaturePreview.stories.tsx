import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { PRO_FEATURES, type ProFeature } from "../../constants";
import { FeaturePreview } from "./FeaturePreview";

const feature = (id: string): ProFeature => {
	const found = PRO_FEATURES.find((entry) => entry.id === id);
	if (!found) throw new Error(`No Pro feature has the id ${id}`);
	return found;
};

/** The dialog's right side: each feature's demo over its own background, then its title and description. */
const meta = {
	title: "Pro features dialog/Feature preview",
	component: FeaturePreview,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background p-6">
				<div className="flex w-[495px] border">
					<Story />
				</div>
			</div>
		),
	],
	args: { selectedFeature: feature("remote-access") },
} satisfies Meta<typeof FeaturePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RemoteAccess: Story = {};
export const Automations: Story = {
	args: { selectedFeature: feature("automations") },
};
export const TeamCollaboration: Story = {
	args: { selectedFeature: feature("team-collaboration") },
};
export const Tasks: Story = { args: { selectedFeature: feature("tasks") } };
export const SlackIntegration: Story = {
	args: { selectedFeature: feature("slack-integration") },
};
/** The one feature on the Team plan, with a TEAM badge. */
export const CloudWorkspaces: Story = {
	args: { selectedFeature: feature("cloud-workspaces") },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("TEAM")).toBeVisible();
	},
};
/** The one feature with a link under its description. */
export const MobileApp: Story = {
	args: { selectedFeature: feature("mobile-app") },
};
/** No feature is marked coming soon today; this is how one would look. */
export const ComingSoon: Story = {
	args: { selectedFeature: { ...feature("tasks"), comingSoon: true } },
};
