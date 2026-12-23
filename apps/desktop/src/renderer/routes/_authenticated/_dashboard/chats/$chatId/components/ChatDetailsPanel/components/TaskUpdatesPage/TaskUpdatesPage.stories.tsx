import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, fn, userEvent, within } from "storybook/test";
import { NOW, STATE, TASK_EVENTS } from "../../fixtures";
import { TaskUpdatesPage } from "./TaskUpdatesPage";

const events = fn(() => ({ events: TASK_EVENTS, nextCursor: null }));

const meta = {
	component: TaskUpdatesPage,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider
				answers={{ "chats.devAutomations.eventsForChat": events }}
			>
				<div className="flex h-[480px] w-[400px] flex-col bg-background">
					<Story />
				</div>
			</StoryCloudTrpcProvider>
		),
	],
	args: {
		chatId: "g-trip",
		devId: "m-trip",
		named: true,
		today: 3,
		state: STATE,
		now: NOW,
		subscribe: null,
		onOpenTask: fn(),
		onShowMessage: fn(),
		onBack: fn(),
		onClose: fn(),
	},
} satisfies Meta<typeof TaskUpdatesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OpensTheTask: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: /Ask the hotel.*Handled · Priya · Trip · Moved the check-in/,
			}),
		);
		await expect(args.onOpenTask).toHaveBeenCalledWith("t-hotel");
		await expect(events).toHaveBeenCalledWith(
			expect.objectContaining({ triggerId: "tasks", devId: "m-trip" }),
		);
	},
};
