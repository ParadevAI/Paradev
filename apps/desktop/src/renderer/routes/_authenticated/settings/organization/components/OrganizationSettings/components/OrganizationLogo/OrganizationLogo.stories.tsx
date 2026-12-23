import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { OrganizationLogo } from "./OrganizationLogo";

const LOGO =
	"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' fill='%234f46e5'/></svg>";

const meta = {
	component: OrganizationLogo,
	args: { logo: null, name: "paradev" },
} satisfies Meta<typeof OrganizationLogo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Uploaded: Story = {
	args: { logo: LOGO },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("img", { name: "Organization logo" }),
		).toBeVisible();
	},
};

export const Initial: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("P")).toBeVisible();
	},
};

export const SmallWithLongName: Story = {
	args: {
		size: "sm",
		name: "Werkstatt für angewandte Softwareentwicklung und Plattformbetrieb GmbH",
	},
	play: async ({ canvasElement }) => {
		const initial = within(canvasElement).getByText("W");
		const box = initial.parentElement;
		if (!box) throw new Error("Expected the logo box");
		await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
	},
};
