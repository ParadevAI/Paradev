import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/chatStoryKit";
import { ChatPreviewCard } from "./ChatPreviewCard";

const CLAMPED_LINES = 3;

/** Lines of `element`'s text that show inside its clipping box. */
function visibleLineCount(element: Element): number {
	const range = document.createRange();
	range.selectNodeContents(element);
	const bottom = element.getBoundingClientRect().bottom;
	const tops = new Set(
		[...range.getClientRects()]
			.filter((rect) => rect.top < bottom - 1)
			.map((rect) => Math.round(rect.top)),
	);
	return tops.size;
}

const MESSAGES = [
	{
		id: "m1",
		from: "user" as const,
		text: "Why does the desktop app reconnect every few seconds?",
	},
	{
		id: "m2",
		from: "agent" as const,
		text: "The reconnect timer resets its delay on every close event, so the backoff never grows. I kept the attempt count across close events and capped the delay at 30 seconds.",
	},
	{
		id: "m3",
		from: "user" as const,
		text: "Add a regression test that passes the clock in.",
	},
	{
		id: "m4",
		from: "agent" as const,
		text: "Done. The test runs in a few milliseconds.",
	},
];

const LONG_TEXT = `${"The relay closed the socket before the host answered, so the desktop app scheduled another attempt. ".repeat(3).trim().slice(0, 219)}…`;
const UNBROKEN = `sk_live_${"0123456789abcdef".repeat(12)}`;

const meta = {
	component: ChatPreviewCard,
	decorators: [
		(Story) => (
			<div className="w-[360px] max-w-full rounded-xl border border-foreground/[0.08] bg-popover shadow-xl">
				<Story />
			</div>
		),
		paneOf(400),
	],
	args: {
		load: {
			status: "ready",
			title: "Relay reconnect loop",
			messages: MESSAGES,
		},
	},
} satisfies Meta<typeof ChatPreviewCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};

export const Loading: Story = {
	args: { load: { status: "loading" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("status"),
		).toHaveAccessibleName("Loading chat");
	},
};

export const Unavailable: Story = { args: { load: { status: "unavailable" } } };

export const Empty: Story = {
	args: { load: { status: "ready", title: "New chat", messages: [] } },
};

export const NoTitle: Story = {
	args: {
		load: { status: "ready", title: null, messages: MESSAGES.slice(0, 1) },
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Chat")).toBeVisible();
	},
};

export const LongTextNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		load: {
			status: "ready",
			title: `Investigate why ${UNBROKEN} keeps appearing in the relay logs after every reconnect`,
			messages: [
				{ id: "m1", from: "user", text: LONG_TEXT },
				{ id: "m2", from: "agent", text: UNBROKEN },
				{ id: "m3", from: "user", text: LONG_TEXT },
				{ id: "m4", from: "agent", text: LONG_TEXT },
			],
		},
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, pane.querySelectorAll("li, span"));
		await expectNoPageScroll(canvasElement);
		const clamped = [...pane.querySelectorAll("li, li *")].filter(
			(element) => getComputedStyle(element).webkitLineClamp !== "none",
		);
		await expect(clamped).toHaveLength(4);
		for (const element of clamped) {
			await expect(visibleLineCount(element)).toBeLessThanOrEqual(
				CLAMPED_LINES,
			);
			await expect(element.scrollWidth).toBeLessThanOrEqual(
				element.clientWidth + 1,
			);
		}
	},
};
