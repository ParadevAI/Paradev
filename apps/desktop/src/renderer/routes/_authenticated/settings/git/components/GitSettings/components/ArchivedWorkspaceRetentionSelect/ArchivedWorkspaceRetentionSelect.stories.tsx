import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ArchivedWorkspaceRetentionSelect } from "./ArchivedWorkspaceRetentionSelect";

const meta = {
	component: ArchivedWorkspaceRetentionSelect,
	args: { value: 24, supportsHours: true, disabled: false, onChange: fn() },
} satisfies Meta<typeof ArchivedWorkspaceRetentionSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ShortRetention: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("combobox"));
		const menu = within(document.body);
		await expect(
			await menu.findByRole("option", { name: "After 1 day" }),
		).toHaveAttribute("data-state", "checked");
		await userEvent.click(menu.getByRole("option", { name: "After 1 hour" }));
		await expect(args.onChange).toHaveBeenCalledWith(1);
	},
};

export const OlderHost: Story = {
	args: { value: 72, supportsHours: false },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("combobox"));
		const menu = within(document.body);
		await expect(await menu.findAllByRole("option")).toHaveLength(3);
		await expect(menu.queryByText("After 1 hour")).toBeNull();
		await expect(menu.queryByText("After 1 day")).toBeNull();
		await userEvent.keyboard("{Escape}");
	},
};

export const Saving: Story = { args: { value: 168, disabled: true } };
