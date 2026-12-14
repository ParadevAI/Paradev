import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { InputsSection } from "./InputsSection";

const meta = {
	title: "Design/Inputs section",
	component: InputsSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof InputsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Branch names cannot end with a space."),
		).toBeVisible();
	},
};

export const SelectOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("combobox"));
		await waitFor(() =>
			expect(within(document.body).getByRole("listbox")).toBeVisible(),
		);
		await expect(
			within(document.body).getByRole("option", { name: "Opus 4.8" }),
		).toBeVisible();
	},
};
