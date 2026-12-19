import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { PAGE_SLUG } from "../../../../fixtures";
import { PageWatchBadge } from "./PageWatchBadge";

const meta = {
	title: "Pages/Header bar/Watch badge",
	component: PageWatchBadge,
	args: {
		slug: PAGE_SLUG,
		initialWatching: true,
		initialAgentId: "claude-review",
	},
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof PageWatchBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NamedAgent: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("claude-review is watching"),
		).toBeVisible();
	},
};

export const UnnamedAgent: Story = {
	args: { initialAgentId: null },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("An agent is watching"),
		).toBeVisible();
	},
};

export const Tooltip: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByText("claude-review is watching"),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("tooltip")).toHaveTextContent(
				"New comments on this page are sent to the agent as you leave them.",
			),
		);
	},
};

export const NotWatching: Story = {
	args: { initialWatching: false, initialAgentId: null },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByText(/watching/)).toBeNull();
	},
};
