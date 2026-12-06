import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, within } from "storybook/test";
import { CliAuthCodeDisplay } from "./CliAuthCodeDisplay";

const meta = {
	title: "CLI/Auth code",
	component: CliAuthCodeDisplay,
	args: {
		code: "Xk9vQ2mT7rLp4wNe",
		state: "c1f0a8e2b7d4",
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-screen items-center justify-center p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CliAuthCodeDisplay>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Authentication Code")).toBeVisible();
		await expect(
			canvas.getByText("Xk9vQ2mT7rLp4wNe#c1f0a8e2b7d4"),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Copy Code" }),
		).toBeVisible();
	},
};

export const Copied: Story = {
	beforeEach: () => {
		spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Copy Code" }));
		await expect(
			await canvas.findByRole("button", { name: "Copied!" }),
		).toBeVisible();
		await expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
			"Xk9vQ2mT7rLp4wNe#c1f0a8e2b7d4",
		);
	},
};

export const LongCode: Story = {
	args: {
		code: "eyJhbGciOiJSUzI1NiIsImtpZCI6InN0b3J5In0.eyJzdWIiOiJ1c2VyXzhmMmMxYSJ9",
		state: "c1f0a8e2b7d4e5f60718293a4b5c6d7e",
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/^eyJhbGciOiJSUzI1NiIs/),
		).toBeVisible();
	},
};
