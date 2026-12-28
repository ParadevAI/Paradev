import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ALL_NAMES, INSTALLED, OWN_DEV } from "../../fixtures";
import { DevPluginPicker } from "./DevPluginPicker";

const meta = {
	component: DevPluginPicker,
	decorators: [
		(Story) => (
			<div className="w-72 bg-background p-4">
				<Story />
			</div>
		),
	],
	args: {
		devId: OWN_DEV.id,
		value: { paradevAccess: true, plugins: ["github", "linear"] },
		installed: INSTALLED,
		hasLoadError: false,
		isDisabled: false,
		onRetryLoad: fn(),
		onChange: fn(),
	},
} satisfies Meta<typeof DevPluginPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const selectAll = (canvasElement: HTMLElement) =>
	within(canvasElement).getByRole("checkbox", { name: "Select all" });

export const SomeOn: Story = {
	play: async ({ canvasElement }) => {
		await expect(selectAll(canvasElement)).toHaveAttribute(
			"aria-checked",
			"mixed",
		);
	},
};

export const SelectsAllFromSome: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(selectAll(canvasElement));
		await expect(args.onChange).toHaveBeenCalledWith({
			paradevAccess: true,
			plugins: ALL_NAMES,
		});
	},
};

export const ClearsAllWhenAllOn: Story = {
	args: { value: { paradevAccess: true, plugins: ALL_NAMES } },
	play: async ({ canvasElement, args }) => {
		await expect(selectAll(canvasElement)).toBeChecked();
		await userEvent.click(selectAll(canvasElement));
		await expect(args.onChange).toHaveBeenCalledWith({
			paradevAccess: false,
			plugins: [],
		});
	},
};

export const Loading: Story = {
	args: { installed: undefined },
	play: async ({ canvasElement }) => {
		await expect(selectAll(canvasElement)).toBeDisabled();
	},
};

export const LoadFailed: Story = {
	args: { installed: undefined, hasLoadError: true },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Try again" }),
		);
		await expect(args.onRetryLoad).toHaveBeenCalledOnce();
	},
};
