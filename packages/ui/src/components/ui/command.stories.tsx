import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ArchiveIcon,
	FolderPlusIcon,
	GitBranchIcon,
	GitPullRequestIcon,
	PlusIcon,
	SettingsIcon,
	TerminalIcon,
} from "lucide-react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	Command,
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator,
	CommandShortcut,
} from "./command";

function PaletteItems() {
	return (
		<>
			<CommandInput placeholder="Type a command or search…" />
			<CommandList>
				<CommandEmpty>No commands found.</CommandEmpty>
				<CommandGroup heading="Workspace">
					<CommandItem>
						<PlusIcon />
						New workspace
						<CommandShortcut>⌘N</CommandShortcut>
					</CommandItem>
					<CommandItem>
						<TerminalIcon />
						New terminal
						<CommandShortcut>⌘T</CommandShortcut>
					</CommandItem>
					<CommandItem>
						<GitPullRequestIcon />
						Create pull request
						<CommandShortcut>⇧⌘P</CommandShortcut>
					</CommandItem>
					<CommandItem disabled>
						<ArchiveIcon />
						Archive workspace
					</CommandItem>
				</CommandGroup>
				<CommandSeparator />
				<CommandGroup heading="General">
					<CommandItem>
						<FolderPlusIcon />
						Add project
					</CommandItem>
					<CommandItem keywords={["preferences", "theme"]}>
						<SettingsIcon />
						Open settings
						<CommandShortcut>⌘,</CommandShortcut>
					</CommandItem>
				</CommandGroup>
			</CommandList>
		</>
	);
}

const meta = {
	title: "UI/Command",
	component: Command,
	decorators: [
		(Story) => (
			<div className="bg-background min-h-screen p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		label: "Command palette",
		className: "h-auto w-[28rem] rounded-lg border shadow-md",
		children: <PaletteItems />,
	},
} satisfies Meta<typeof Command>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Filtered: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByRole("combobox"), "pull");
		await waitFor(() =>
			expect(canvas.queryByText("New workspace")).not.toBeInTheDocument(),
		);
		await expect(
			canvas.getByRole("option", { name: /Create pull request/ }),
		).toHaveAttribute("aria-selected", "true");
	},
};

export const MatchedByKeyword: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByRole("combobox"), "theme");
		await waitFor(() => expect(canvas.getAllByRole("option")).toHaveLength(1));
		await expect(canvas.getByText("Open settings")).toBeVisible();
	},
};

export const Empty: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByRole("combobox"), "deploy to production");
		await expect(await canvas.findByText("No commands found.")).toBeVisible();
	},
};

export const BranchPicker: Story = {
	args: {
		label: "Base branch",
		className: "h-auto w-72 rounded-lg border shadow-md",
		defaultValue: "release/1.42",
		children: (
			<>
				<CommandInput
					placeholder="Find a branch…"
					leading={<GitBranchIcon className="size-4 shrink-0 opacity-50" />}
				/>
				<CommandList className="max-h-40">
					<CommandEmpty>No branch matches.</CommandEmpty>
					<CommandGroup>
						{[
							"main",
							"release/1.42",
							"dana/fix-login-redirect",
							"priya/cloud-usage-overage",
							"storybook-setup-proposal",
							"mk/mobile-live-activity",
							"chore/upgrade-electron-41",
						].map((branch) => (
							<CommandItem key={branch} value={branch} className="font-mono">
								{branch}
							</CommandItem>
						))}
					</CommandGroup>
				</CommandList>
			</>
		),
	},
};

export const Dialog: Story = {
	render: () => (
		<CommandDialog
			defaultOpen
			onOpenChange={fn()}
			title="Command palette"
			description="Search for a command to run."
		>
			<PaletteItems />
		</CommandDialog>
	),
	play: async () => {
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(within(dialog).getByRole("combobox")).toHaveFocus();
		await expect(dialog).toHaveAccessibleName("Command palette");
		await expect(
			within(dialog).getByText("Command palette"),
		).toBeInTheDocument();
	},
};

export const DialogWithoutCloseButton: Story = {
	render: () => (
		<CommandDialog defaultOpen showCloseButton={false} className="sm:max-w-md">
			<PaletteItems />
		</CommandDialog>
	),
	play: async () => {
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(
			within(dialog).queryByRole("button", { name: /close/i }),
		).not.toBeInTheDocument();
		await expect(dialog).toHaveAccessibleName("Command Palette");
		await expect(dialog).toHaveAccessibleDescription(
			"Search for a command to run...",
		);
	},
};
