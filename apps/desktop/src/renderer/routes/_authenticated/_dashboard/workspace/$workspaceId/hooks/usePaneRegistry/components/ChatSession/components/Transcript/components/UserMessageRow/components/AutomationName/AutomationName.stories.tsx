import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { AutomationName } from "./AutomationName";

const meta = {
	component: AutomationName,
	args: { id: "c6986638-4376-458f-a0fb-43a9b4699ea8" },
} satisfies Meta<typeof AutomationName>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Named: Story = {
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider
				answers={{ "automation.get": () => ({ name: "Morning brief" }) }}
			>
				<Story />
			</StoryCloudTrpcProvider>
		),
	],
};

export const Unavailable: Story = {
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider
				answers={{
					"automation.get": () => {
						throw new Error("Unknown automation");
					},
				}}
			>
				<Story />
			</StoryCloudTrpcProvider>
		),
	],
};
