import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect } from "storybook/test";
import { AutomationName } from "./AutomationName";

const meta = {
	component: AutomationName,
	args: { sessionId: "morning", id: "c6986638-4376-458f-a0fb-43a9b4699ea8" },
} satisfies Meta<typeof AutomationName>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Named: Story = {
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider
				answers={{
					"automation.listOrgRuns": () => ({
						runs: [
							{ chatSessionId: "morning", automationName: "Morning brief" },
						],
					}),
				}}
			>
				<Story />
			</StoryCloudTrpcProvider>
		),
	],
};

export const DifferentChat: Story = {
	...Named,
	args: { sessionId: "unrelated" },
	play: async ({ canvas }) => {
		await expect(canvas.getByText("Automation")).toBeVisible();
		await expect(canvas.queryByText("Morning brief")).toBeNull();
	},
};

export const Unavailable: Story = {
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider
				answers={{
					"automation.listOrgRuns": () => {
						throw new Error("Unknown automation");
					},
				}}
			>
				<Story />
			</StoryCloudTrpcProvider>
		),
	],
};
