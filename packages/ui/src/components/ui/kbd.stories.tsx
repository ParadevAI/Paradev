import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowDownIcon, ArrowUpIcon, CommandIcon } from "lucide-react";
import { Button } from "./button";
import { Kbd, KbdGroup } from "./kbd";

const meta = {
	title: "UI/Kbd",
	component: Kbd,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { children: "Esc" } };

export const Group: Story = {
	render: () => (
		<KbdGroup>
			<Kbd>⌘</Kbd>
			<Kbd>⇧</Kbd>
			<Kbd>P</Kbd>
		</KbdGroup>
	),
};

export const WithIcons: Story = {
	render: () => (
		<div className="flex items-center gap-2 text-sm text-muted-foreground">
			<KbdGroup>
				<Kbd>
					<ArrowUpIcon />
				</Kbd>
				<Kbd>
					<ArrowDownIcon />
				</Kbd>
			</KbdGroup>
			to move between workspaces
		</div>
	),
};

export const IconAndText: Story = {
	args: {
		children: (
			<>
				<CommandIcon />
				Enter
			</>
		),
	},
};

export const InButton: Story = {
	render: () => (
		<Button variant="outline" size="sm">
			New workspace
			<KbdGroup>
				<Kbd>⌘</Kbd>
				<Kbd>N</Kbd>
			</KbdGroup>
		</Button>
	),
};

export const InSentence: Story = {
	render: () => (
		<p className="text-sm">
			Press <Kbd>⌘</Kbd> <Kbd>K</Kbd> to open the command palette, then{" "}
			<Kbd>Enter</Kbd> to run the selected command.
		</p>
	),
};
