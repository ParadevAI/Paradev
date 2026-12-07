import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { CommentModeButton } from "./CommentModeButton";

const meta = {
	title: "Page comments/Comment mode button",
	component: CommentModeButton,
	decorators: [
		(Story) => (
			<div className="flex min-h-screen items-start bg-background p-6">
				<Story />
			</div>
		),
	],
	args: { enabled: false, openCount: 0, onToggle: fn() },
} satisfies Meta<typeof CommentModeButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};

export const On: Story = {
	args: { enabled: true },
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button");
		await expect(button).toHaveAttribute("aria-pressed", "true");
		await expect(getComputedStyle(button).backgroundColor).not.toBe(
			"rgba(0, 0, 0, 0)",
		);
	},
};

/** The count is of open threads; resolved ones are not counted. */
export const OpenThreads: Story = {
	args: { openCount: 4 },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("Comment on this page 4");
	},
};

/** The smaller form, for a pane's tab bar. */
export const Compact: Story = { args: { compact: true, openCount: 12 } };

export const Hovered: Story = {
	decorators: [
		(Story) => (
			<div className="px-24">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("button"));
		await expect(
			await within(document.body).findByRole("tooltip"),
		).toHaveTextContent("Comment on this page");
	},
};
