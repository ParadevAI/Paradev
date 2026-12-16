import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { TokenStorage } from "./TokenStorage";

const meta = {
	component: TokenStorage,
	args: { value: "local", onChange: fn() },
	decorators: [
		(Story) => (
			<div className="max-w-xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof TokenStorage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Local: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("radio", { name: /Local/ })).toBeChecked();
		await userEvent.click(canvas.getByRole("radio", { name: /Managed/ }));
		await expect(args.onChange).toHaveBeenCalledWith("managed");
	},
};
export const Managed: Story = { args: { value: "managed" } };
