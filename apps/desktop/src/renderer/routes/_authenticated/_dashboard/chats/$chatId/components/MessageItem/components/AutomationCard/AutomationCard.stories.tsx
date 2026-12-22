import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { AUTOMATION_CHANGE } from "../../fixtures";
import { AutomationCard } from "./AutomationCard";

const meta = {
	component: AutomationCard,
	decorators: [
		(Story) => (
			<div className="w-[480px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: { change: AUTOMATION_CHANGE, onOpen: fn() },
} satisfies Meta<typeof AutomationCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Created: Story = {
	play: async ({ canvasElement, args }) => {
		const card = within(canvasElement).getByRole("button", {
			name: "Added the trigger “Watch #support” New message in #support",
		});
		await userEvent.click(card);
		await expect(args.onOpen).toHaveBeenCalledOnce();
	},
};

export const ChangedToTwoTriggers: Story = {
	args: {
		change: {
			...AUTOMATION_CHANGE,
			name: "Tell the chat about new questions from customers and about refunds",
			action: "changed",
			triggers: [
				{
					kind: "slack",
					config: {
						event: "message_in_channel",
						channels: { mode: "list", ids: ["C0123", "C0456"] },
						messageFilter: { pattern: "refund" },
					},
				},
				{
					kind: "schedule",
					config: {
						rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0",
					},
				},
			],
			labels: { C0123: "#support", C0456: "#customer-questions" },
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"New message with “refund” in #support and #customer-questions",
			),
		).toBeVisible();
	},
};

export const Paused: Story = {
	args: { change: { ...AUTOMATION_CHANGE, action: "paused" } },
};

export const Resumed: Story = {
	args: { change: { ...AUTOMATION_CHANGE, action: "resumed" } },
};

export const Removed: Story = {
	args: { change: { ...AUTOMATION_CHANGE, action: "deleted" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Removed the trigger “Watch #support”"),
		).toBeVisible();
	},
};
