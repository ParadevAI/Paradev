import type { Meta, StoryObj } from "@storybook/react-vite";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AgentInstallFailureCard } from "./AgentInstallFailureCard";

const meta = {
	component: AgentInstallFailureCard,
	args: {
		agent: "claude",
		name: "Claude Code",
		vendor: "Anthropic",
		manualInstall: {
			label: "Install it yourself",
			url: "https://code.claude.com/docs/en/setup",
		},
		onRetry: fn(),
		onCheckAgain: fn(async () => false),
		reason: "unsupported",
		menuItems: <DropdownMenuItem>Show details</DropdownMenuItem>,
	},
} satisfies Meta<typeof AgentInstallFailureCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ManualInstall: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("alert")).toHaveTextContent(
			"Automatic installation requires macOS.",
		);
		await expect(
			canvas.queryByRole("button", { name: "Try again" }),
		).toBeNull();
		await expect(
			canvas.getByRole("button", { name: "Install it yourself" }),
		).toBeVisible();
	},
};
export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div style={{ width: 288 }}>
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const row = within(canvasElement).getByRole("region", {
			name: "Claude Code",
		});
		await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
	},
};
export const DownloadFailed: Story = {
	args: { reason: "download" },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await expect(args.onRetry).toHaveBeenCalledOnce();
		await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
		const menu = within(await within(document.body).findByRole("menu"));
		await waitFor(() =>
			expect(
				menu.getByRole("menuitem", { name: "Install it yourself" }),
			).toBeVisible(),
		);
		await userEvent.click(menu.getByRole("menuitem", { name: "Check again" }));
		await expect(
			await canvas.findByText("Paradev still can't find Claude Code."),
		).toBeVisible();
	},
};
