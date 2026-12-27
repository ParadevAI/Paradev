import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { PaneErrorBoundary } from "./PaneErrorBoundary";

function TerminalOutput() {
	return (
		<div className="flex-1 p-3 font-mono text-xs text-muted-foreground">
			$ bun dev
		</div>
	);
}

function BrokenTerminal(): never {
	throw new Error("Cannot read properties of undefined (reading 'cols')");
}

const meta = {
	title: "Panes/PaneErrorBoundary",
	component: PaneErrorBoundary,
	decorators: [
		(Story) => (
			<div className="flex h-[240px] w-[420px] rounded-md border border-border bg-background">
				<Story />
			</div>
		),
	],
	args: {
		resetKey: "terminal-1",
		onClose: fn(),
		onError: fn(),
		children: <TerminalOutput />,
	},
} satisfies Meta<typeof PaneErrorBoundary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Healthy: Story = {
	play: async ({ args, canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("$ bun dev"),
		).toBeVisible();
		await expect(args.onError).not.toHaveBeenCalled();
	},
};

export const Failed: Story = {
	args: { children: <BrokenTerminal /> },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("This pane hit an error"),
		).toBeVisible();
		await expect(
			canvas.getByText("Cannot read properties of undefined (reading 'cols')"),
		).toBeVisible();
		await expect(args.onError).toHaveBeenCalled();
		await userEvent.click(canvas.getByRole("button", { name: "Close pane" }));
		await expect(args.onClose).toHaveBeenCalledTimes(1);
	},
};
