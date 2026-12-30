import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	eventMessage,
	NOW,
	PR_OPENED,
	STATE,
	STRETCH,
} from "../../../EventListPopover/fixtures";
import { ChatHeader } from "./ChatHeader";

const chat = (id: string) => {
	const found = STATE.chats.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`The fixture has no chat ${id}`);
	return found;
};

const RUNNING = [
	...STRETCH,
	PR_OPENED,
	eventMessage("ENG-316", 58, { title: "ENG-316: Invite email never arrives" }),
];

const meta = {
	component: ChatHeader,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<div className="h-[640px] w-[820px] bg-background">
				<Story />
			</div>
		),
	],
	args: {
		state: STATE,
		chat: chat("g-me"),
		title: "Juniper",
		events: RUNNING,
		now: NOW,
		onTalk: fn(),
		isPanelOpen: false,
		onTogglePanel: fn(),
		isCovered: false,
	},
} satisfies Meta<typeof ChatHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Toggle Right Sidebar" }),
		);
		await expect(args.onTogglePanel).toHaveBeenCalledOnce();
		await userEvent.click(
			canvas.getByRole("button", { name: "2 events running" }),
		);
		const list = await within(document.body).findByRole("dialog");
		await waitFor(() =>
			expect(
				within(list)
					.getAllByRole("listitem")
					.slice(0, 2)
					.map((row) => row.querySelector("a")?.textContent),
			).toEqual([
				expect.stringContaining("Invite email never arrives"),
				expect.stringContaining("Fix the flaky deploy"),
			]),
		);
	},
};

export const NothingRuns: Story = {
	args: { events: STRETCH },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement)
				.getAllByRole("button")
				.map((button) => button.getAttribute("aria-label")),
		).toEqual(["Toggle Right Sidebar"]);
	},
};

export const LongGroupNameWithPanelOpen: Story = {
	args: {
		chat: chat("g-trip"),
		title: "Lisbon trip with everyone from the design team",
		isPanelOpen: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { level: 1 }).getBoundingClientRect().width,
		).toBeLessThanOrEqual(200);
		await expect(
			canvas.queryByRole("button", { name: "Toggle Right Sidebar" }),
		).toBeNull();
	},
};
