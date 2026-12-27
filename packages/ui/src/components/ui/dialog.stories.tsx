import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "./dialog";
import { Input } from "./input";
import { Label } from "./label";

const meta = {
	title: "UI/Dialog",
	component: Dialog,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const CHANGED_FILES = [
	"apps/desktop/src/renderer/routes/workspace/WorkspacePage.tsx",
	"apps/desktop/src/renderer/routes/workspace/components/DiffPane/DiffPane.tsx",
	"apps/desktop/src/renderer/routes/workspace/components/DiffPane/index.ts",
	"apps/desktop/src/renderer/stores/workspaceStore/workspaceStore.ts",
	"packages/host-service/src/git/status.ts",
	"packages/host-service/src/git/status.test.ts",
	"packages/host-service/src/git/worktree.ts",
	"packages/trpc/src/router/workspace/workspace.ts",
	"packages/trpc/src/router/workspace/schema.ts",
	"packages/ui/src/components/ui/dialog.tsx",
	"packages/ui/src/components/ui/button.tsx",
	"packages/db/src/schema/workspaces.ts",
	"packages/db/src/schema/projects.ts",
	"packages/shared/src/git/parseWorktreeList.ts",
	"packages/shared/src/git/parseWorktreeList.test.ts",
	"docs/agent-tooling.md",
	"docs/environment-variables.md",
	"scripts/release/README.md",
	"bun.lock",
	"package.json",
];

export const Default: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Dialog {...args}>
			<DialogTrigger asChild>
				<Button variant="outline">Archive workspace</Button>
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Archive this workspace?</DialogTitle>
					<DialogDescription>
						The agent stops and the worktree is removed from this machine. The
						branch fix/terminal-resize and its pull request stay on GitHub.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline">Cancel</Button>
					</DialogClose>
					<Button>Archive workspace</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	),
};

export const WithForm: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Dialog {...args}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>New workspace</DialogTitle>
					<DialogDescription>
						A workspace is an isolated checkout of the project with its own
						branch.
					</DialogDescription>
				</DialogHeader>
				<div className="grid gap-4">
					<div className="grid gap-2">
						<Label htmlFor="workspace-name">Name</Label>
						<Input id="workspace-name" defaultValue="Fix terminal resize" />
					</div>
					<div className="grid gap-2">
						<Label htmlFor="workspace-branch">Branch</Label>
						<Input id="workspace-branch" defaultValue="fix/terminal-resize" />
					</div>
				</div>
				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline">Cancel</Button>
					</DialogClose>
					<Button>Create workspace</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	),
};

export const Destructive: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Dialog {...args}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Delete project "paradev"?</DialogTitle>
					<DialogDescription>
						This deletes 4 workspaces and their chat history. Files on disk and
						the GitHub repository are not changed. You cannot undo this.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline">Cancel</Button>
					</DialogClose>
					<Button variant="destructive">Delete project</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	),
};

export const WithoutCloseButton: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Dialog {...args}>
			<DialogContent showCloseButton={false}>
				<DialogHeader>
					<DialogTitle>Update ready</DialogTitle>
					<DialogDescription>
						Version 1.42.0 is downloaded. Restart to finish the update. Running
						agents continue after the restart.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline">Later</Button>
					</DialogClose>
					<Button>Restart now</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	),
};

export const ScrollingContent: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Dialog {...args}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Discard 20 changed files?</DialogTitle>
					<DialogDescription>
						These files go back to the last commit.
					</DialogDescription>
				</DialogHeader>
				<ul className="max-h-60 overflow-y-auto rounded-md border p-3 font-mono text-xs">
					{CHANGED_FILES.map((file) => (
						<li key={file} className="truncate py-0.5">
							{file}
						</li>
					))}
				</ul>
				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline">Cancel</Button>
					</DialogClose>
					<Button variant="destructive">Discard changes</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	),
};

export const Modal: Story = {
	args: { defaultOpen: true, modal: true },
	render: Default.render,
};

export const OpensFromTrigger: Story = {
	render: Default.render,
	play: async ({ canvasElement }) => {
		const body = within(document.body);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Archive workspace" }),
		);
		await waitFor(() => expect(body.getByRole("dialog")).toBeVisible());
		const cancel = body.getByRole("button", { name: "Cancel" });
		await waitFor(() => expect(cancel).toHaveFocus());
		await expect(body.getByRole("dialog")).not.toHaveFocus();
		await userEvent.click(cancel);
		await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
	},
};

export const KeyboardFocusWithoutFocusableContent: Story = {
	render: (args) => (
		<Dialog {...args}>
			<DialogTrigger asChild>
				<Button variant="outline">Show sync status</Button>
			</DialogTrigger>
			<DialogContent showCloseButton={false}>
				<DialogHeader>
					<DialogTitle>Sync in progress</DialogTitle>
					<DialogDescription>
						Paradev is copying 3 workspaces to the cloud. Press Escape to close
						this window.
					</DialogDescription>
				</DialogHeader>
			</DialogContent>
		</Dialog>
	),
	play: async () => {
		await userEvent.tab();
		await userEvent.keyboard("{Enter}");
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toHaveFocus());
		await expect(dialog.matches(":focus-visible")).toBe(true);
		await waitFor(() =>
			expect(getComputedStyle(dialog).boxShadow).toMatch(/0px 0px 0px 3px/),
		);
	},
};
