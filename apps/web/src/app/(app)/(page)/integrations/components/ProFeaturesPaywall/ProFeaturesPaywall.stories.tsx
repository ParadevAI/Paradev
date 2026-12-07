import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { storyRouter } from "@/lib/storybook/next-navigation";
import { ProFeaturesPaywall } from "./ProFeaturesPaywall";

const meta = {
	title: "Integrations/Pro features paywall",
	component: ProFeaturesPaywall,
	args: {
		featureId: "tasks",
		triggerSource: "integration-linear",
		onClose: fn(),
	},
} satisfies Meta<typeof ProFeaturesPaywall>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FromLinear: Story = {
	play: async () => {
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("dialog")).toBeVisible());
		await expect(
			body.getByText(/Track and manage tasks synced from Linear/),
		).toBeVisible();
		await expect(
			document.querySelector("[data-slot='dialog-overlay']"),
		).toBeVisible();
	},
};

export const FromGitHub: Story = {
	args: { featureId: "remote-access", triggerSource: "integration-github" },
	play: async ({ args }) => {
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("dialog")).toBeVisible());
		await expect(
			body.getByText(/Reach this Mac from anywhere via the Paradev relay/),
		).toBeVisible();
		await userEvent.click(
			body.getByRole("button", { name: "Get Paradev Pro" }),
		);
		await expect(storyRouter.push).toHaveBeenCalledWith(
			"/settings/billing/plans",
		);
		await expect(args.onClose).toHaveBeenCalled();
	},
};
