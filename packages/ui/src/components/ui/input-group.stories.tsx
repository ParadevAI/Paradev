import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ArrowUpIcon,
	CopyIcon,
	PaperclipIcon,
	SearchIcon,
	XIcon,
} from "lucide-react";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
	InputGroupText,
	InputGroupTextarea,
} from "./input-group";
import { Kbd } from "./kbd";

const meta = {
	title: "UI/InputGroup",
	component: InputGroup,
	decorators: [
		(Story) => (
			<div className="w-[440px] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof InputGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InlineStart: Story = {
	render: (args) => (
		<InputGroup {...args}>
			<InputGroupInput
				aria-label="Search workspaces"
				placeholder="Search workspaces"
			/>
			<InputGroupAddon>
				<SearchIcon />
			</InputGroupAddon>
		</InputGroup>
	),
};

export const InlineEnd: Story = {
	render: (args) => (
		<InputGroup {...args}>
			<InputGroupInput
				aria-label="Search tasks"
				defaultValue="terminal resize"
			/>
			<InputGroupAddon>
				<SearchIcon />
			</InputGroupAddon>
			<InputGroupAddon align="inline-end">
				<InputGroupText>12 results</InputGroupText>
				<InputGroupButton size="icon-xs" aria-label="Clear search">
					<XIcon />
				</InputGroupButton>
			</InputGroupAddon>
		</InputGroup>
	),
};

export const TextAddons: Story = {
	render: (args) => (
		<InputGroup {...args}>
			<InputGroupAddon>
				<InputGroupText>github.com/</InputGroupText>
			</InputGroupAddon>
			<InputGroupInput
				aria-label="Repository"
				defaultValue="northwind/paradev"
			/>
			<InputGroupAddon align="inline-end">
				<InputGroupText>.git</InputGroupText>
			</InputGroupAddon>
		</InputGroup>
	),
};

export const WithKbd: Story = {
	render: (args) => (
		<InputGroup {...args}>
			<InputGroupInput
				aria-label="Command palette"
				placeholder="Run a command"
			/>
			<InputGroupAddon align="inline-end">
				<Kbd>⌘</Kbd>
				<Kbd>K</Kbd>
			</InputGroupAddon>
		</InputGroup>
	),
};

export const ButtonSizes: Story = {
	render: (args) => (
		<div className="grid gap-4">
			<InputGroup {...args}>
				<InputGroupInput
					aria-label="Branch name"
					defaultValue="fix/terminal-resize"
					readOnly
				/>
				<InputGroupAddon align="inline-end">
					<InputGroupButton size="xs">
						<CopyIcon />
						Copy
					</InputGroupButton>
				</InputGroupAddon>
			</InputGroup>
			<InputGroup {...args}>
				<InputGroupInput
					aria-label="Invite by email"
					placeholder="teammate@northwind.dev"
				/>
				<InputGroupAddon align="inline-end">
					<InputGroupButton size="sm" variant="default">
						Invite
					</InputGroupButton>
				</InputGroupAddon>
			</InputGroup>
			<InputGroup {...args}>
				<InputGroupInput
					aria-label="Workspace path"
					defaultValue="~/.paradev/worktrees/paradev/fix-terminal-resize"
					readOnly
				/>
				<InputGroupAddon align="inline-end">
					<InputGroupButton size="icon-xs" aria-label="Copy path">
						<CopyIcon />
					</InputGroupButton>
				</InputGroupAddon>
			</InputGroup>
			<InputGroup {...args}>
				<InputGroupInput
					aria-label="Follow-up"
					placeholder="Send a follow-up"
				/>
				<InputGroupAddon align="inline-end">
					<InputGroupButton size="icon-sm" variant="default" aria-label="Send">
						<ArrowUpIcon />
					</InputGroupButton>
				</InputGroupAddon>
			</InputGroup>
		</div>
	),
};

export const BlockAddons: Story = {
	render: (args) => (
		<InputGroup {...args}>
			<InputGroupAddon align="block-start" className="border-b">
				<InputGroupText>paradev · fix/terminal-resize</InputGroupText>
			</InputGroupAddon>
			<InputGroupTextarea
				aria-label="Prompt"
				rows={3}
				defaultValue="The terminal keeps its old width after the sidebar closes. Find the cause and add a regression test."
			/>
			<InputGroupAddon align="block-end">
				<InputGroupButton size="icon-xs" aria-label="Attach file">
					<PaperclipIcon />
				</InputGroupButton>
				<InputGroupText className="ml-auto">Claude Code</InputGroupText>
				<InputGroupButton size="icon-xs" variant="default" aria-label="Send">
					<ArrowUpIcon />
				</InputGroupButton>
			</InputGroupAddon>
		</InputGroup>
	),
};

export const Invalid: Story = {
	render: (args) => (
		<InputGroup {...args}>
			<InputGroupAddon>
				<InputGroupText>origin/</InputGroupText>
			</InputGroupAddon>
			<InputGroupInput
				aria-label="Branch name"
				defaultValue="fix terminal resize"
				aria-invalid
			/>
		</InputGroup>
	),
};

export const Disabled: Story = {
	args: { "data-disabled": true } as Story["args"],
	render: (args) => (
		<InputGroup {...args}>
			<InputGroupAddon>
				<SearchIcon />
			</InputGroupAddon>
			<InputGroupInput
				aria-label="Search pull requests"
				placeholder="Connect GitHub to search pull requests"
				disabled
			/>
			<InputGroupAddon align="inline-end">
				<InputGroupButton disabled>Search</InputGroupButton>
			</InputGroupAddon>
		</InputGroup>
	),
};
