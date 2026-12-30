import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { AUTOMATION_CHANGE } from "../../fixtures";
import { AutomationNote } from "./AutomationNote";

const meta = {
	component: AutomationNote,
	decorators: [
		(Story) => (
			<div className="w-[480px] bg-background py-6">
				<Story />
			</div>
		),
	],
	args: {
		messageId: "automation-card",
		devName: "Trip",
		change: AUTOMATION_CHANGE,
		onOpen: fn(),
	},
} satisfies Meta<typeof AutomationNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Added: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Trip added a trigger: Watch #support · New message in #support",
			}),
		);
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
		await expect(within(canvasElement).getByRole("button")).toHaveTextContent(
			"New message with “refund” in #support and #customer-questions · Weekdays at 9:00 AM",
		);
	},
};

export const Paused: Story = {
	args: { change: { ...AUTOMATION_CHANGE, action: "paused" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: "Trip paused a trigger: Watch #support",
			}),
		).toBeVisible();
	},
};
