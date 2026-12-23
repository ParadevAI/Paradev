import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { StoryTrpc } from "../../../../utils/chatStoryKit";
import { EnvironmentLinkLabel } from "./EnvironmentLinkLabel";

const meta = {
	component: EnvironmentLinkLabel,
	args: { environmentId: "env-1" },
} satisfies Meta<typeof EnvironmentLinkLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {};

export const Named: Story = {
	decorators: [
		(Story) => (
			<StoryTrpc
				cloud={{
					"environment.get": () => ({ id: "env-1", name: "Staging box" }),
				}}
			>
				<Story />
			</StoryTrpc>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Staging box"),
		).toBeVisible();
	},
};

export const NotFound: Story = {
	decorators: [
		(Story) => (
			<StoryTrpc
				cloud={{
					"environment.get": () => {
						throw new Error("Environment not found");
					},
				}}
			>
				<Story />
			</StoryTrpc>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Environment")).toBeVisible();
	},
};
