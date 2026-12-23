import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ChevronDownIcon,
	GitBranchIcon,
	MinusIcon,
	PlusIcon,
} from "lucide-react";
import { Button } from "./button";
import {
	ButtonGroup,
	ButtonGroupSeparator,
	ButtonGroupText,
} from "./button-group";
import { Input } from "./input";

const meta = {
	title: "UI/ButtonGroup",
	component: ButtonGroup,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		"aria-label": "Diff view",
		children: (
			<>
				<Button variant="outline">Unified</Button>
				<Button variant="outline">Split</Button>
				<Button variant="outline">Files</Button>
			</>
		),
	},
} satisfies Meta<typeof ButtonGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Horizontal: Story = {};

export const Vertical: Story = {
	args: {
		orientation: "vertical",
		"aria-label": "Terminal font size",
		children: (
			<>
				<Button variant="outline" size="icon" aria-label="Larger text">
					<PlusIcon />
				</Button>
				<Button variant="outline" size="icon" aria-label="Smaller text">
					<MinusIcon />
				</Button>
			</>
		),
	},
};

export const SplitButton: Story = {
	args: {
		"aria-label": "Create pull request",
		children: (
			<>
				<Button variant="secondary">Create pull request</Button>
				<ButtonGroupSeparator />
				<Button variant="secondary" size="icon" aria-label="More options">
					<ChevronDownIcon />
				</Button>
			</>
		),
	},
};

export const WithTextAndInput: Story = {
	args: {
		className: "w-96",
		"aria-label": "Branch name",
		children: (
			<>
				<ButtonGroupText>
					<GitBranchIcon />
					dana/
				</ButtonGroupText>
				<Input defaultValue="fix-login-redirect" aria-label="Branch name" />
				<Button variant="outline">Rename</Button>
			</>
		),
	},
};

export const Nested: Story = {
	args: {
		"aria-label": "Pull request actions",
		children: (
			<>
				<ButtonGroup>
					<Button variant="outline" size="sm">
						Approve
					</Button>
					<Button variant="outline" size="sm">
						Request changes
					</Button>
				</ButtonGroup>
				<ButtonGroup>
					<Button variant="outline" size="sm">
						Merge
					</Button>
					<Button variant="outline" size="icon-sm" aria-label="Merge options">
						<ChevronDownIcon />
					</Button>
				</ButtonGroup>
			</>
		),
	},
};

export const DisabledItem: Story = {
	args: {
		"aria-label": "Workspace actions",
		children: (
			<>
				<Button variant="outline">Open in editor</Button>
				<Button variant="outline" disabled>
					Open pull request
				</Button>
				<Button variant="outline">Archive</Button>
			</>
		),
	},
};
