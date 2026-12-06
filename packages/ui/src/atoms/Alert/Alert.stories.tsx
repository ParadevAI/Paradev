import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "../../components/ui/button";
import { Alerter, type AlertOptions, alert } from "./Alert";

const meta = {
	title: "Atoms/Alert",
	component: Alerter,
	parameters: { layout: "centered" },
} satisfies Meta<typeof Alerter>;

export default meta;
type Story = StoryObj<typeof meta>;

function alertStory(triggerLabel: string, options: AlertOptions): Story {
	return {
		render: () => (
			<div className="bg-background p-8 text-foreground">
				<Button variant="outline" onClick={() => alert(options)}>
					{triggerLabel}
				</Button>
				<Alerter />
			</div>
		),
		play: async ({ canvasElement }) => {
			await userEvent.click(
				within(canvasElement).getByRole("button", { name: triggerLabel }),
			);
			const dialog = await within(document.body).findByRole("dialog", {
				name: options.title,
			});
			await waitFor(() => expect(dialog).toBeVisible());
		},
	};
}

export const Confirm: Story = alertStory("Close terminal", {
	title: "Close this terminal?",
	description: "The dev server in this terminal is still running.",
	actions: [
		{ label: "Close terminal", onClick: fn() },
		{ label: "Cancel", variant: "outline", onClick: fn() },
	],
	onDismiss: fn(),
});

export const Destructive: Story = alertStory("Delete workspace", {
	title: "Delete billing-page-redesign?",
	description:
		"This removes the worktree and its local branch. You cannot undo this action.",
	actions: [
		{ label: "Delete workspace", variant: "destructive", onClick: fn() },
		{ label: "Cancel", variant: "ghost", onClick: fn() },
	],
	onDismiss: fn(),
});

export const WithCheckbox: Story = alertStory("Quit", {
	title: "Quit with 3 agents running?",
	description: "The agents stop when the app quits.",
	checkbox: { label: "Do not ask again", defaultChecked: true },
	actions: [
		{ label: "Quit", onClick: fn() },
		{ label: "Cancel", variant: "outline", onClick: fn() },
	],
	onDismiss: fn(),
});

export const WithDetails: Story = alertStory("Discard changes", {
	title: "Discard all changes?",
	description: "These files go back to the last commit:",
	details: (
		<ul className="list-disc space-y-1 pl-5 font-mono text-xs text-muted-foreground">
			<li>apps/web/src/app/settings/billing/page.tsx</li>
			<li>packages/ui/src/components/PlanComparison/PlanComparison.tsx</li>
			<li>packages/shared/src/billing.ts</li>
		</ul>
	),
	actions: [
		{ label: "Discard changes", variant: "destructive", onClick: fn() },
		{ label: "Keep changes", variant: "outline", onClick: fn() },
	],
	onDismiss: fn(),
});

export const ThreeActions: Story = alertStory("Close workspace", {
	title: "Save the changes before you close?",
	description: "The workspace has 4 files that are not committed.",
	actions: [
		{ label: "Commit and close", onClick: fn() },
		{ label: "Close without commit", variant: "secondary", onClick: fn() },
		{ label: "Cancel", variant: "ghost", onClick: fn() },
	],
	onDismiss: fn(),
});

const archiveStory = alertStory("Archive workspace", {
	title: "Archive terminal-scroll-fix?",
	description: "The cloud workspace stops and its files are kept for 30 days.",
	actions: [
		{ label: "Archive", onClick: () => new Promise<void>(() => {}) },
		{ label: "Cancel", variant: "outline", onClick: fn() },
	],
});

export const ActionPending: Story = {
	...archiveStory,
	play: async (context) => {
		await archiveStory.play?.(context);
		const dialogElement = await within(document.body).findByRole("dialog");
		const dialog = within(dialogElement);
		await userEvent.click(dialog.getByRole("button", { name: "Archive" }));
		await expect(
			await dialog.findByRole("button", { name: "Loading..." }),
		).toBeDisabled();
		await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
		await userEvent.keyboard("{Shift}");
		dialogElement.focus();
		await expect(dialogElement).toHaveFocus();
		await expect(dialogElement).toHaveStyle({ outlineStyle: "none" });
	},
};
