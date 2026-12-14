import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { HIDDEN_PROJECTS } from "../../fixtures";
import { DashboardSidebarHiddenProjects } from "./DashboardSidebarHiddenProjects";

const meta = {
	component: DashboardSidebarHiddenProjects,
	decorators: [
		(Story) => (
			<div className="w-64 bg-background py-2">
				<Story />
			</div>
		),
	],
	args: {
		projects: HIDDEN_PROJECTS,
		onShow: fn(),
	},
} satisfies Meta<typeof DashboardSidebarHiddenProjects>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SeveralHidden: Story = {};

export const OneHidden: Story = {
	args: { projects: HIDDEN_PROJECTS.slice(0, 1) },
};

export const ChoosingAProjectShowsIt: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "2 hidden projects" }),
		);
		const item = await within(document.body).findByRole("menuitem", {
			name: /Marketing site/,
		});
		await waitFor(() => expect(item).toBeVisible());
		await userEvent.click(item);
		await expect(args.onShow).toHaveBeenCalledWith("project-marketing-site");
	},
};
