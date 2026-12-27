import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { GitHubIssueAuthor } from "./GitHubIssueAuthor";

const meta = {
	component: GitHubIssueAuthor,
	args: { login: "octocat" },
	render: (args) => (
		<div className="@container" style={{ width: "var(--row-width)" }}>
			<button
				type="button"
				className="flex w-full items-center gap-3 text-left"
			>
				<span className="min-w-0 flex-1 truncate">Fix the login redirect</span>
				<GitHubIssueAuthor {...args} />
			</button>
		</div>
	),
} satisfies Meta<typeof GitHubIssueAuthor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NarrowRow: Story = {
	decorators: [
		(Story) => (
			<div style={{ "--row-width": "320px" } as React.CSSProperties}>
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const login = within(canvasElement).getByText("octocat");
		await expect(login.getBoundingClientRect().width).toBeLessThanOrEqual(1);
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("Fix the login redirect octocat");
	},
};

export const WideRow: Story = {
	decorators: [
		(Story) => (
			<div style={{ "--row-width": "640px" } as React.CSSProperties}>
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("octocat")).toBeVisible();
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("Fix the login redirect octocat");
	},
};
