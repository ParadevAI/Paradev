import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
	EnterEnabledAlertDialogContent,
} from "./alert-dialog";
import { Button } from "./button";

const LONG_WORKSPACE_NAME =
	"fix-terminal-scroll-position-after-resize-when-the-agent-prints-a-very-long-line-of-output-without-any-line-breaks-2c0494a6";

const meta = {
	title: "UI/AlertDialog",
	component: AlertDialog,
	decorators: [
		(Story) => (
			<div className="bg-background min-h-screen p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: { defaultOpen: true, onOpenChange: fn() },
} satisfies Meta<typeof AlertDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
	render: (args) => (
		<AlertDialog {...args}>
			<AlertDialogTrigger asChild>
				<Button variant="outline">Archive workspace</Button>
			</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Archive this workspace?</AlertDialogTitle>
					<AlertDialogDescription>
						The agent stops and the worktree is removed from this machine. The
						branch and its pull request stay on GitHub.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction>Archive</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	),
};

export const Destructive: Story = {
	render: (args) => (
		<AlertDialog {...args}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Delete project "paradev"?</AlertDialogTitle>
					<AlertDialogDescription>
						This deletes the project and its 12 workspaces for everyone in
						Northwind Labs. You cannot undo this.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive">
						Delete project
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	),
};

export const ActionDisabled: Story = {
	render: (args) => (
		<AlertDialog {...args}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Discard uncommitted changes?</AlertDialogTitle>
					<AlertDialogDescription>
						Discarding 14 changed files. This can take a moment.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive" disabled>
						Discarding…
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	),
};

export const SmallActions: Story = {
	render: (args) => (
		<AlertDialog {...args}>
			<AlertDialogContent className="sm:max-w-sm">
				<AlertDialogHeader>
					<AlertDialogTitle>Stop the agent?</AlertDialogTitle>
					<AlertDialogDescription>
						Claude Code is in the middle of a turn. Its work so far stays in the
						workspace.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel className="h-8 px-3">
						Keep running
					</AlertDialogCancel>
					<AlertDialogAction size="sm" variant="secondary">
						Stop agent
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	),
};

export const LongContent: Story = {
	render: (args) => (
		<AlertDialog {...args}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Delete {LONG_WORKSPACE_NAME}?</AlertDialogTitle>
					<AlertDialogDescription>
						The setup script failed and left files behind in
						/Users/dana/.paradev/worktrees/paradev/{LONG_WORKSPACE_NAME}
						/node_modules/.cache. Deleting the workspace removes them.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<pre className="bg-muted max-h-[60vh] overflow-auto rounded-md p-3 text-xs">
					{Array.from(
						{ length: 60 },
						(_, line) =>
							`error TS2307: Cannot find module './generated/icons-${line + 1}'`,
					).join("\n")}
				</pre>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive">
						Delete workspace
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	),
};

export const EnterEnabled: Story = {
	render: (args) => (
		<AlertDialog {...args}>
			<EnterEnabledAlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Merge pull request #10556?</AlertDialogTitle>
					<AlertDialogDescription>
						All 9 checks passed. The branch is squashed into main and the
						workspace is archived.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction>Merge</AlertDialogAction>
				</AlertDialogFooter>
			</EnterEnabledAlertDialogContent>
		</AlertDialog>
	),
	play: async () => {
		const body = within(document.body);
		await waitFor(() =>
			expect(body.getByRole("button", { name: "Merge" })).toHaveFocus(),
		);
	},
};

export const OpenedFromTrigger: Story = {
	args: { defaultOpen: false },
	render: Open.render,
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Archive workspace" }),
		);
		const dialog = await within(document.body).findByRole("alertdialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(
			within(dialog).getByRole("button", { name: "Cancel" }),
		).toHaveFocus();
		await expect(args.onOpenChange).toHaveBeenCalledWith(true);
	},
};
