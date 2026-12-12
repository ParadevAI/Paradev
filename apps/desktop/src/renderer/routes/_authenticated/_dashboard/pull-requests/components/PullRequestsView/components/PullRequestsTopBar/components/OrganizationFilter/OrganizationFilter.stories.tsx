import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { OrganizationFilter } from "./OrganizationFilter";

const meta = {
	component: OrganizationFilter,
	decorators: [
		(Story) => (
			<div className="w-80 p-2">
				<Story />
			</div>
		),
	],
	args: {
		organizations: ["microsoft", "ParadevAI", "vercel"],
		value: null,
		onChange: fn(),
	},
} satisfies Meta<typeof OrganizationFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const All: Story = {};

export const SelectAnotherOrganization: Story = {
	args: { value: "ParadevAI" },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Organization ParadevAI",
			}),
		);
		const page = within(document.body);
		await userEvent.type(await page.findByRole("combobox"), "@VER");
		await userEvent.click(await page.findByRole("option", { name: "vercel" }));
		await expect(args.onChange).toHaveBeenCalledWith("ParadevAI,vercel");
	},
};

export const ClearSelection: Story = {
	args: { value: "microsoft,ParadevAI,vercel" },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await userEvent.click(
			await within(document.body).findByRole("option", {
				name: "All organizations",
			}),
		);
		await expect(args.onChange).toHaveBeenCalledWith(null);
	},
};
