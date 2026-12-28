import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, userEvent, within } from "storybook/test";
import { RunErrorPopover } from "./RunErrorPopover";

const meta = {
	component: RunErrorPopover,
	args: {
		automationId: "automation-1",
		error:
			"Cloud usage is used up for this period. An owner can upgrade to Team or Ultra in Settings, Billing.",
		errorCode: "cloud_usage_limit_reached",
	},
	decorators: [
		(Story) => (
			<StoryRouter>
				<div className="w-80">
					<Story />
				</div>
			</StoryRouter>
		),
	],
} satisfies Meta<typeof RunErrorPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CloudUsageUsedUp: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(await within(canvasElement).findByRole("button"));
		await expect(
			await within(document.body).findByRole("link", { name: "Open billing" }),
		).toHaveAttribute("href", "/settings/billing");
	},
};
