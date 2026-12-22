import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, fn, userEvent, within } from "storybook/test";
import { eventCounts } from "../../utils/eventStretches";
import { NOW, STATE, STRETCH } from "../EventCard/fixtures";
import { EventSummary } from "./EventSummary";

const stretchOf = (events: typeof STRETCH) => ({
	kind: "eventStretch" as const,
	key: `events-${events[0]?.id}`,
	devId: "m-trip",
	events,
	counts: eventCounts(events),
});

const QUIET = STRETCH.filter((event) => event.eventStatus !== "told");

const meta = {
	component: EventSummary,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<div className="w-[720px] bg-background py-4">
				<Story />
			</div>
		),
	],
	args: { state: STATE, stretch: stretchOf(QUIET), onTalk: fn() },
} satisfies Meta<typeof EventSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Folded: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("5 events came in: 3 from Linear and 2 from Sentry."),
		).toBeVisible();
		await expect(canvas.getByText("Handled 2 on its own.")).toBeVisible();
		await expect(canvas.getByText("3 needed nothing.")).toBeVisible();
		await expect(canvas.queryByText(/Told you about/)).toBeNull();
		await expect(
			canvas.queryByRole("button", { name: "Talk about this" }),
		).toBeNull();
	},
};

export const Opened: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const toggle = canvas.getByRole("button", { name: "Show all 5 events" });
		await userEvent.click(toggle);
		await expect(
			canvas.getAllByRole("button", { name: "Talk about this" }),
		).toHaveLength(5);
		await userEvent.click(canvas.getByRole("button", { name: "Hide events" }));
		await expect(
			canvas.queryByRole("button", { name: "Talk about this" }),
		).toBeNull();
	},
};

export const OpensForAJumpToAFoldedEvent: Story = {
	args: { highlightedId: QUIET[1]?.id },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Hide events" }),
		).toBeVisible();
		await expect(
			canvas.getAllByRole("button", { name: "Talk about this" }),
		).toHaveLength(QUIET.length);
	},
};

export const WithToldEvent: Story = {
	args: { stretch: stretchOf(STRETCH) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				"Told you about 1: ENG-312: Checkout fails for EU cards.",
			),
		).toBeVisible();
		await expect(
			canvas.getAllByRole("button", { name: "Talk about this" }),
		).toHaveLength(1);
	},
};
