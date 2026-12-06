import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ClickableFilePath } from "./clickable-file-path";

const meta = {
	title: "AI Elements/ClickableFilePath",
	component: ClickableFilePath,
	args: {
		path: "packages/ui/src/components/ai-elements/bash-tool.tsx",
		onOpen: fn(),
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 font-mono text-muted-foreground text-xs">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ClickableFilePath>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await expect(args.onOpen).toHaveBeenCalledTimes(1);
	},
};

export const NotClickable: Story = {
	args: { onOpen: undefined },
};

export const FullPathDisplay: Story = {
	args: {
		display: "packages/ui/src/components/ai-elements/bash-tool.tsx",
	},
};

export const BareFileName: Story = {
	args: { path: "AGENTS.md" },
};

export const KeyboardInsideButton: Story = {
	render: (args) => (
		<button
			className="flex h-7 items-center gap-1.5 rounded-md px-1 hover:bg-muted/30"
			onClick={fn()}
			type="button"
		>
			<span className="text-foreground">Read</span>
			<ClickableFilePath {...args} />
		</button>
	),
	play: async ({ args, canvasElement }) => {
		const path = within(canvasElement).getByRole("button", {
			name: /^Open .* in file pane$/,
		});
		path.focus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onOpen).toHaveBeenCalledTimes(1);
	},
};
