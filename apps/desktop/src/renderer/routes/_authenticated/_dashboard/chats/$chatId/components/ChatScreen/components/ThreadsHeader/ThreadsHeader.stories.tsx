import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ChatState } from "@superset/chats-core";
import { useState } from "react";
import { LuMessageSquare, LuSquareCheck } from "react-icons/lu";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { triggerProvider } from "../../../../utils/describeTrigger";
import {
	ASKS,
	chatOf,
	GROUP_PERSONS,
	LISTED,
	LOADED,
	NEW,
	NOW,
	PERSONS,
} from "../../../ThreadConversation/fixtures";
import type { ThreadTabItem } from "../../hooks/useThreadTabItems";
import { ThreadsHeader } from "./ThreadsHeader";

const CHECKOUT: ThreadTabItem = {
	id: ASKS,
	title: "Checkout fails for EU cards",
	icon: triggerProvider("slack")?.icon ?? LuMessageSquare,
	status: "done",
	isUnread: false,
};
const TASK: ThreadTabItem = {
	id: "task:t-login",
	title: "Fix the login redirect",
	icon: LuSquareCheck,
	status: "done",
	isUnread: false,
};
const NEW_TAB: ThreadTabItem = {
	id: NEW,
	title: "New thread",
	icon: LuMessageSquare,
	status: "done",
	isUnread: false,
};

const withOlder = (
	older: NonNullable<ChatState["olderThreads"]>[string],
): ChatState => ({ ...LISTED, olderThreads: { "g-me": older } });

const quiet: ChatState = {
	...LISTED,
	threads: LISTED.threads
		?.filter(({ id }) => id === PERSONS)
		.map((thread) => ({ ...thread, unread: 1 })),
};

const meta = {
	component: ThreadsHeader,
	render: function WithList(args) {
		const [isListOpen, setListOpen] = useState(false);
		return (
			<ThreadsHeader
				{...args}
				isListOpen={isListOpen}
				onListOpenChange={setListOpen}
			/>
		);
	},
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<div className="h-[640px] w-[820px] bg-background">
				<Story />
			</div>
		),
	],
	args: {
		state: LOADED,
		chat: chatOf("g-me"),
		title: "Juniper",
		unread: 0,
		tabs: [TASK, CHECKOUT],
		activeTab: null,
		onShowTab: fn(),
		onCloseTab: fn(),
		onNewThread: fn(),
		now: NOW,
		onOpenThread: fn(),
		onLoadThread: fn(async () => {}),
		onLoadMoreThreads: fn(async () => {}),
		isListOpen: false,
		onListOpenChange: fn(),
		isPanelOpen: false,
		onTogglePanel: fn(),
		isCovered: false,
		isDimmed: false,
	},
} satisfies Meta<typeof ThreadsHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const openList = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", {
			name: /^(2 threads running|Threads)/,
		}),
	);
	return within(await within(document.body).findByRole("dialog"));
};

export const MainInFront: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const threads = canvas.getByRole("button", {
			name: "2 threads running, needs you",
		});
		const dot = threads.querySelector(".rounded-full");
		await expect(dot?.getBoundingClientRect().left).toBeGreaterThanOrEqual(
			within(threads).getByText("2").getBoundingClientRect().right,
		);
		await expect(
			canvas.getByRole("button", { name: "Juniper" }),
		).toHaveAttribute("aria-current", "page");
		await expect(
			canvas.queryByRole("button", { name: "Close Juniper" }),
		).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "New thread" }));
		await expect(args.onNewThread).toHaveBeenCalledOnce();
	},
};

export const CloseShowsOnFocus: Story = {
	args: { activeTab: ASKS },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const tab = canvas.getByRole("button", { name: CHECKOUT.title });
		const close = canvas.getByRole("button", {
			name: `Close ${CHECKOUT.title}`,
		});
		await expect(
			tab.parentElement?.getBoundingClientRect().width,
		).toBeLessThanOrEqual(200);
		const cover = close.parentElement;
		await expect(cover).toHaveStyle({ opacity: "0" });
		tab.focus();
		await waitFor(() => expect(cover).toHaveStyle({ opacity: "1" }));
		await userEvent.click(close);
		await expect(args.onCloseTab).toHaveBeenCalledWith(ASKS);
		await expect(args.onShowTab).not.toHaveBeenCalled();
	},
};

export const WhatGoesOnInEach: Story = {
	args: {
		unread: 3,
		tabs: [
			{ ...TASK, isUnread: true },
			{ ...CHECKOUT, status: "needsYou", isUnread: true },
			{ ...TASK, id: "task:t-export", title: "Export", status: "running" },
			{ ...TASK, id: "task:t-docs", title: "Docs", status: "waiting" },
			NEW_TAB,
		],
		activeTab: NEW,
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(within(canvasElement).getByRole("navigation"))
				.getAllByRole("button")
				.map((button) => button.getAttribute("aria-label"))
				.filter((label) => !label?.startsWith("Close")),
		).toEqual([
			"Juniper, unread",
			"Fix the login redirect, unread",
			"Checkout fails for EU cards, needs you",
			"Export, running",
			"Docs, waiting",
			"New thread",
		]);
		const docs = within(canvasElement).getByRole("button", {
			name: "Docs, waiting",
		});
		await expect(docs.getBoundingClientRect().width).toBeLessThan(80);
	},
};

export const MoreTabsThanFit: Story = {
	args: {
		tabs: [
			...["a", "b", "c", "d", "e"].map((id) => ({ ...CHECKOUT, id })),
			TASK,
		],
		activeTab: TASK.id,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const strip = canvas.getByRole("navigation").getBoundingClientRect();
		await expect(
			canvas
				.getAllByRole("button", { name: CHECKOUT.title })
				.map((tab) => tab.parentElement?.getBoundingClientRect().width),
		).toEqual([120, 120, 120, 120, 120]);
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: TASK.title }).getBoundingClientRect()
					.right,
			).toBeLessThanOrEqual(strip.right),
		);
		await expect(
			canvas.getByRole("button", { name: "Toggle Right Sidebar" }),
		).toBeVisible();
	},
};

export const List: Story = {
	args: {
		state: {
			...LOADED,
			threads: LOADED.threads?.map((thread) =>
				thread.id === PERSONS
					? { ...thread, title: "@Juniper, draft the changelog" }
					: thread,
			),
			olderThreads: { "g-me": { hasMore: false, loading: false } },
		},
	},
	play: async ({ canvasElement, args }) => {
		const list = await openList(canvasElement);
		await expect(
			list.getByRole("button", { name: /^draft the changelog/ }),
		).toBeInTheDocument();
		await expect(
			list.getAllByRole("heading").map((heading) => heading.textContent),
		).toEqual(["Needs you1", "Running2", "Waiting1", "Done4"]);
		await waitFor(() =>
			expect(
				list.getByText("File this as urgent and tell the web team?"),
			).toBeVisible(),
		);
		await userEvent.click(
			list.getByRole("button", { name: /^The export never finishes/ }),
		);
		await expect(args.onOpenThread).toHaveBeenCalledWith("th-export");
	},
};

/** A failed event ends its thread, but it is not a success. */
export const ListWithAFailedEvent: Story = {
	args: {
		state: {
			...LOADED,
			messages: LOADED.messages.map((message) =>
				message.eventStatus === "did"
					? { ...message, eventStatus: "failed" as const }
					: message,
			),
		},
	},
	play: async ({ canvasElement }) => {
		const list = await openList(canvasElement);
		const row = list.getByRole("button", { name: /^How do I change/ });
		await expect(row).toHaveTextContent(
			"Could not finish · Answered in Slack with the steps",
		);
		await expect(row.querySelector(".rounded-full")).toHaveClass(
			"bg-destructive",
		);
	},
};

export const ListLoadsTheQuestions: Story = {
	args: { state: LISTED },
	play: async ({ canvasElement, args }) => {
		const list = await openList(canvasElement);
		await waitFor(() => expect(list.getByText("Asking you")).toBeVisible());
		await waitFor(() => expect(args.onLoadThread).toHaveBeenCalledWith(ASKS));
	},
};

export const ListLoadsMore: Story = {
	args: { state: withOlder({ hasMore: true, loading: false }) },
	play: async ({ canvasElement, args }) => {
		const list = await openList(canvasElement);
		await waitFor(() =>
			expect(list.getByRole("heading", { name: "Done" })).toBeVisible(),
		);
		list.getAllByRole("listitem").at(-1)?.scrollIntoView();
		await waitFor(() => expect(args.onLoadMoreThreads).toHaveBeenCalled());
	},
};

export const ListCouldNotLoadMore: Story = {
	args: { state: withOlder({ hasMore: true, loading: false, failed: true }) },
	play: async ({ canvasElement, args }) => {
		const list = await openList(canvasElement);
		await expect(args.onLoadMoreThreads).not.toHaveBeenCalled();
		await userEvent.click(list.getByRole("button", { name: "Try again" }));
		await expect(args.onLoadMoreThreads).toHaveBeenCalledOnce();
	},
};

export const NothingRuns: Story = {
	args: { state: quiet },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Threads, unread" }),
		).toBeVisible();
	},
};

export const NoThreads: Story = {
	args: {
		state: {
			...withOlder({ hasMore: false, loading: false }),
			threads: [],
		},
		tabs: [],
	},
	play: async ({ canvasElement }) => {
		const list = await openList(canvasElement);
		await waitFor(() =>
			expect(list.getByText("No threads yet.")).toBeVisible(),
		);
	},
};

export const InAGroup: Story = {
	args: {
		chat: chatOf("g-trip"),
		title: "Trip",
		tabs: [
			{ ...NEW_TAB, id: GROUP_PERSONS, title: "Where do we eat on Friday?" },
		],
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			within(canvas.getByRole("navigation"))
				.getAllByRole("button")
				.map((button) => button.getAttribute("aria-label")),
		).toEqual([
			"Trip",
			"Where do we eat on Friday?",
			"Close Where do we eat on Friday?",
		]);
		await userEvent.click(canvas.getByRole("button", { name: "New thread" }));
		await expect(args.onNewThread).toHaveBeenCalledOnce();
		await expect(
			canvas.getByRole("button", { name: "Toggle Right Sidebar" }),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: "1 thread running" }),
		);
		const list = within(await within(document.body).findByRole("dialog"));
		await waitFor(() =>
			expect(list.getByText("Trip · Working on it")).toBeVisible(),
		);
		await expect(list.getByText("Trip")).toBeVisible();
	},
};
