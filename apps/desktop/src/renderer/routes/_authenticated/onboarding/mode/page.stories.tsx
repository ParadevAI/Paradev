import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { useAgentModeStore } from "../stores/agentModeStore";
import { Route } from "./page";

const OnboardingModePage = Route.options.component as () => React.JSX.Element;

const meta = {
	component: OnboardingModePage,
	beforeEach: () => {
		useAgentModeStore.getState().reset();
		return () => useAgentModeStore.getState().reset();
	},
	decorators: [
		(Story) => (
			<div className="w-[680px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof OnboardingModePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChatByDefault: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("radio", { name: "Chat" })).toBeChecked();
		await expect(
			canvas.getByRole("radio", { name: "Terminal" }),
		).not.toBeChecked();
		await expect(useAgentModeStore.getState().picked).toBe("chat");
	},
};

export const TerminalPicked: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("radio", { name: "Terminal" }));
		await expect(canvas.getByRole("radio", { name: "Terminal" })).toBeChecked();
		await expect(canvas.getByRole("radio", { name: "Chat" })).not.toBeChecked();
		await expect(useAgentModeStore.getState().picked).toBe("terminal");
	},
};
