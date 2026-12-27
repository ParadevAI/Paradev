import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { BranchPrefixControl } from "./BranchPrefixControl";

const meta = {
	component: BranchPrefixControl,
	args: { mode: "none", customPrefix: null, onChange: fn() },
} satisfies Meta<typeof BranchPrefixControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoPrefix: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByPlaceholderText("Prefix"),
		).toBeNull();
	},
};

export const GitHubUsername: Story = { args: { mode: "github" } };

export const ProjectOverrideDefault: Story = {
	args: { mode: null, showDefault: true },
};

export const Disabled: Story = {
	args: { mode: "author", disabled: true },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("combobox")).toBeDisabled();
	},
};

export const CustomSanitizedOnBlur: Story = {
	args: { mode: "custom", customPrefix: "team" },
	play: async ({ args, canvasElement }) => {
		const input = within(canvasElement).getByPlaceholderText("Prefix");
		await userEvent.clear(input);
		await userEvent.type(input, "Platform Infra/");
		await userEvent.tab();
		await expect(args.onChange).toHaveBeenLastCalledWith({
			mode: "custom",
			customPrefix: (input as HTMLInputElement).value,
		});
		await expect((input as HTMLInputElement).value).not.toContain(" ");
	},
};

export const CustomLongPrefix: Story = {
	args: {
		mode: "custom",
		customPrefix: "alexandra-konstantinopoulou-platform-infrastructure",
	},
};
