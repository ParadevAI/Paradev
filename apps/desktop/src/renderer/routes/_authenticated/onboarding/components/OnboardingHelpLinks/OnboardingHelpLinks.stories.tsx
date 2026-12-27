import type { Meta, StoryObj } from "@storybook/react-vite";
import { COMPANY } from "@superset/shared/constants";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { OnboardingHelpLinks } from "./OnboardingHelpLinks";

const openUrl = fn();

const meta = {
	component: OnboardingHelpLinks,
	beforeEach: () => {
		openUrl.mockClear();
	},
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{ "external.openUrl": (input) => openUrl(input) }}
			>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
} satisfies Meta<typeof OnboardingHelpLinks>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Sign out" }),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Get support" }));
		await waitFor(() =>
			expect(openUrl).toHaveBeenCalledWith(COMPANY.REPORT_ISSUE_URL),
		);
		await expect(openUrl).toHaveBeenCalledOnce();
	},
};
