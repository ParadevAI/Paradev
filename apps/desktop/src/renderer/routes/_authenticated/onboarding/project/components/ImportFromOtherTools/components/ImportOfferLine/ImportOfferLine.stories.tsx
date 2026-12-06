import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { conductorOffer, multiToolOffer } from "../../fixtures";
import { ImportOfferLine } from "./ImportOfferLine";

const meta = {
	component: ImportOfferLine,
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.frameWidth ?? 680 }}>
				<Story />
			</div>
		),
	],
	args: {
		offer: conductorOffer,
		disabled: false,
		onOpen: fn(),
	},
} satisfies Meta<typeof ImportOfferLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneTool: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Import from Conductor",
			}),
		);
		await expect(args.onOpen).toHaveBeenCalledOnce();
	},
};

export const SeveralTools: Story = {
	args: { offer: multiToolOffer },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: "Import from Conductor, T3 Code, Orca, and Claude Squad",
			}),
		).toBeVisible();
	},
};

export const Narrow: Story = {
	args: { offer: multiToolOffer },
	parameters: { frameWidth: 260 },
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button");
		await expect(button.scrollWidth).toBeGreaterThan(button.clientWidth);
	},
};

export const Disabled: Story = {
	args: { disabled: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: "Import from Conductor",
			}),
		).toBeDisabled();
	},
};
