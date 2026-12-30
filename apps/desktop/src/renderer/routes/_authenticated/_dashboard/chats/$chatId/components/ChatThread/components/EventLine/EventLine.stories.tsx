import type { Meta, StoryObj } from "@storybook/react-vite";
import { fromBootstrap } from "@superset/chats-sync";
import { apiThread, bootstrap } from "@superset/chats-sync/test-fixtures";
import { useState } from "react";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { WorkspacePreviewProvider } from "../../../../providers/WorkspacePreviewProvider";
import {
	eventMessage,
	NOW,
	PR_OPENED,
	STATE,
	STRETCH,
} from "../../../EventListPopover/fixtures";
import { EventLine } from "./EventLine";

const stretchOf = (events: typeof STRETCH) => ({
	kind: "eventStretch" as const,
	key: `events-${events[0]?.id}`,
	devId: "m-trip",
	events,
});

const BUSY = [
	...STRETCH,
	PR_OPENED,
	eventMessage("ENG-315", 51, {
		title: "ENG-315: Export stops at 10,000 rows",
		status: "failed",
		note: "The Dev ran out of time.",
	}),
];

const meta = {
	component: EventLine,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<div className="h-[640px] w-[720px] bg-background py-4">
				<Story />
			</div>
		),
	],
	args: {
		state: STATE,
		stretch: stretchOf(BUSY),
		isGroup: false,
		now: NOW,
		onTalk: fn(),
	},
} satisfies Meta<typeof EventLine>;

export default meta;
type Story = StoryObj<typeof meta>;

const list = () => within(document.body).findByRole("dialog");

export const RunningAndFailed: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: "8 events · 5 handled · 1 running · 1 failed",
			}),
		).toBeVisible();
	},
};

export const OneEventInAGroup: Story = {
	args: { stretch: stretchOf(STRETCH.slice(0, 1)), isGroup: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: "Trip · 1 event · 1 handled",
			}),
		).toBeVisible();
	},
};

export const Opened: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		const events = within(await list());
		await expect(
			events.getAllByRole("heading").map((heading) => heading.textContent),
		).toEqual(["Running1", "Done7"]);
		await expect(
			events
				.getAllByRole("listitem")
				.map((row) => row.querySelector("a")?.href),
		).toEqual([
			PR_OPENED.event?.url,
			...BUSY.filter((message) => message.eventStatus)
				.toReversed()
				.map((message) => message.event?.url),
		]);
		await userEvent.click(
			events.getByRole("button", {
				name: "Talk about ENG-312: Checkout fails for EU cards",
			}),
		);
		await expect(args.onTalk).toHaveBeenCalledWith(STRETCH[2]);
		await waitFor(() =>
			expect(within(document.body).queryByRole("dialog")).toBeNull(),
		);
	},
};

export const OpensForAJumpToOneOfThem: Story = {
	args: { highlight: { id: STRETCH[1]?.id ?? "" } },
	play: async ({ canvasElement }) => {
		await expect(
			canvasElement.querySelector(`[data-message-id="${STRETCH[1]?.id}"]`),
		).not.toBeNull();
		const events = await list();
		const row = within(events)
			.getByText(/^TypeError: Cannot read/)
			.closest("li");
		await waitFor(() =>
			expect(row?.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				events.getBoundingClientRect().bottom,
			),
		);
		await expect(events).toHaveFocus();
	},
};

export const OpensAgainForASecondJumpToTheSameEvent: Story = {
	render: function JumpTwice(args) {
		const [highlight, setHighlight] = useState({ id: STRETCH[1]?.id ?? "" });
		return (
			<>
				<button
					type="button"
					onClick={() => setHighlight({ id: highlight.id })}
				>
					Jump again
				</button>
				<EventLine {...args} highlight={highlight} />
			</>
		);
	},
	play: async ({ canvasElement }) => {
		await list();
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(within(document.body).queryByRole("dialog")).toBeNull(),
		);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Jump again" }),
		);
		await waitFor(async () => expect(await list()).toBeVisible());
	},
};

const EXPORTS = eventMessage("exports", 52, {
	source: "slack",
	title: "The export never finishes",
});
const ONBOARDING = eventMessage("pr-483", 53, {
	source: "github",
	title: "PR #483: Update the onboarding copy",
});
const CARDS = eventMessage("cards", 54, {
	source: "slack",
	title: "Checkout fails for EU cards",
});
const turn = { turnId: "turn-1", devId: "m-trip" };
const thread = (
	event: typeof EXPORTS,
	fields: Partial<Parameters<typeof apiThread>[0]>,
) =>
	apiThread({
		id: `thread-${event.id}`,
		groupId: "g-trip",
		title: event.text,
		automationId: "auto-triage",
		automationRunId: event.automationRunId,
		...fields,
	});
const openThread = fn();

export const EachEventInItsThread: Story = {
	args: {
		state: fromBootstrap(
			bootstrap({
				threads: [
					thread(EXPORTS, { turns: [{ ...turn, status: "running" }] }),
					thread(ONBOARDING, { turns: [{ ...turn, status: "queued" }] }),
					thread(CARDS, { questions: [{ id: "q1", forUserId: null }] }),
				],
			}),
		),
		stretch: stretchOf([...STRETCH.slice(0, 1), EXPORTS, ONBOARDING, CARDS]),
	},
	decorators: [
		(Story) => (
			<WorkspacePreviewProvider
				value={{ openWorkspace: fn(), openPage: fn(), openThread }}
			>
				<Story />
			</WorkspacePreviewProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "4 events · 1 handled · 1 running · 1 waiting",
			}),
		);
		const events = within(await list());
		await expect(
			events.getAllByRole("heading").map((heading) => heading.textContent),
		).toEqual(["Needs you1", "Running1", "Waiting1", "Done1"]);
		await userEvent.click(
			events.getByRole("button", { name: /^The export never finishes/ }),
		);
		await expect(openThread).toHaveBeenCalledWith({
			chatId: "g-trip",
			threadId: "thread-exports",
		});
	},
};

const toggleThreadList = fn();

export const InItsThread: Story = {
	args: {
		isInThread: true,
		state: fromBootstrap(
			bootstrap({
				threads: [
					apiThread({
						id: "thread-pr",
						groupId: "g-trip",
						title: PR_OPENED.text,
						automationId: "auto-triage",
						turns: [{ ...turn, status: "running" }],
					}),
				],
			}),
		),
		stretch: stretchOf(
			[...STRETCH.slice(0, 1), PR_OPENED].map((message) => ({
				...message,
				threadId: "thread-pr",
			})),
		),
	},
	decorators: [
		(Story) => (
			<WorkspacePreviewProvider
				value={{
					openWorkspace: fn(),
					openPage: fn(),
					openThread,
					toggleThreadList,
				}}
			>
				<Story />
			</WorkspacePreviewProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "2 events · 1 handled · 1 running",
			}),
		);
		const events = within(await list());
		await expect(
			events
				.getAllByRole("listitem")
				.map((row) => row.querySelector("a")?.href),
		).toEqual([PR_OPENED.event?.url, STRETCH[0]?.event?.url]);
		await expect(toggleThreadList).not.toHaveBeenCalled();
	},
};
