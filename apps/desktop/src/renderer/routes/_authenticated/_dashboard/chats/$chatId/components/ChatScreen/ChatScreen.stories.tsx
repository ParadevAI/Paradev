import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ChatState } from "@superset/chats-core";
import { ApiError } from "@superset/chats-sync";
import type { ReactNode } from "react";
import { DndProvider } from "react-dnd";
import {
	getDispatchChord,
	type HotkeyId,
	PLATFORM,
	useHotkeyOverridesStore,
} from "renderer/hotkeys";
import { dragDropManager } from "renderer/lib/dnd";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryLocalHostService } from "renderer/lib/storybook/StoryLocalHostService";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { ContentCard } from "renderer/routes/_authenticated/_dashboard/components/ContentCard";
import {
	TitleBarSlotsProvider,
	useTitleBarSideWidth,
	useTitleBarSlots,
} from "renderer/routes/_authenticated/_dashboard/providers/TitleBarSlotsProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { ChatsStore } from "../../../hooks/useChatsStore";
import { useChatsBridge } from "../../../stores/chatsBridge";
import {
	chatTabsKey,
	taskTab,
	useThreadTabsStore,
} from "../../../stores/threadTabsStore";
import {
	ASKS,
	chats,
	GROUP_PERSONS,
	GROUP_TRIGGERS,
	LOADED,
	NOW,
	PERSONS,
	TASK_ID,
	TASK_THREAD,
	talk,
	taskActions,
	threadSync,
} from "../ThreadConversation/fixtures";
import { ChatScreen } from "./ChatScreen";
import { useChatSidePanelStore } from "./stores/chatSidePanelStore";

/** Presses the keys a hotkey has on this system where the focus is. */
function pressHotkey(id: HotkeyId) {
	const parts = (getDispatchChord(id) ?? "").split("+");
	const key = parts.at(-1) ?? "";
	document.activeElement?.dispatchEvent(
		new KeyboardEvent("keydown", {
			key,
			code: `Key${key.toUpperCase()}`,
			metaKey: parts.includes("meta"),
			ctrlKey: parts.includes("ctrl"),
			shiftKey: parts.includes("shift"),
			altKey: parts.includes("alt"),
			bubbles: true,
			cancelable: true,
		}),
	);
}

function TitleBarRow() {
	const { setMain, setSide } = useTitleBarSlots();
	return (
		<div className="flex h-11 shrink-0 items-stretch [--header-tab-selected:var(--shell-tab-selected)]">
			<div
				data-testid="title-bar"
				className="flex min-w-0 flex-1"
				ref={setMain}
			/>
			<div
				className="flex shrink-0"
				style={{ width: useTitleBarSideWidth() ?? 0 }}
				ref={setSide}
			/>
		</div>
	);
}

/** The window around a screen: its title bar, and the card the screen is on. */
const InTheWindow = ({ children }: { children: ReactNode }) => (
	<TitleBarSlotsProvider>
		<div className="fixed inset-0 flex flex-col bg-shell-frame pl-1.5">
			<TitleBarRow />
			<ContentCard joinsSidebar={false}>{children}</ContentCard>
		</div>
	</TitleBarSlotsProvider>
);

const fileInput = (within: HTMLElement) =>
	within.querySelector<HTMLInputElement>('input[type="file"]') as HTMLElement;

const LINKED_CHAT = "0b0f7a1e-1111-4222-8333-444455556666";
const LINKED_THREAD = "9c9f7a1e-1111-4222-8333-444455556666";
/** The group with ids as the server makes them, which a link must have. */
const WITH_LINK: ChatState = JSON.parse(
	JSON.stringify(LOADED)
		.replaceAll("g-trip", LINKED_CHAT)
		.replaceAll(GROUP_PERSONS, LINKED_THREAD)
		.replace(
			"I put the open points here as threads.",
			`Please answer in [the dinner thread](https://app.paradev.com/chats/${LINKED_CHAT}/threads/${LINKED_THREAD}).`,
		),
);

const reads = { view: fn() };

const STORE = {
	...chats,
	state: LOADED,
	dispatch: talk.dispatch,
	showsWork: () => false,
	watchChat: fn(),
	watchThreads: fn(),
	threadSync: {
		...threadSync,
		look: fn(async () => {}),
		loadMore: fn(async () => {}),
		view: fn(),
	},
	live: {
		subscribe: () => () => {},
		files: talk.files,
		typing: talk.typing,
		loadOlderMessages: talk.loadOlder,
		loadOlderWork: fn(),
		reads,
	},
} as unknown as ChatsStore;

const meta = {
	component: ChatScreen,
	beforeEach: () => {
		const unfreeze = freezeTime(NOW);
		useChatsBridge.getState().setStore(STORE);
		useThreadTabsStore.setState({
			open: {
				[chatTabsKey(LOADED.meId, "g-trip")]: [GROUP_TRIGGERS, GROUP_PERSONS],
			},
			active: {},
		});
		useChatSidePanelStore.setState({ chats: {} });
		return () => {
			useChatsBridge.getState().setStore(null);
			useThreadTabsStore.setState({ open: {}, active: {} });
			useChatSidePanelStore.setState({ chats: {} });
			unfreeze();
		};
	},
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider answers={{}}>
				<StoryLocalHostService>
					<StoryRouter>
						<DndProvider manager={dragDropManager}>
							<div className="flex h-[640px] w-[1000px] bg-background">
								<Story />
							</div>
						</DndProvider>
					</StoryRouter>
				</StoryLocalHostService>
			</StoryCloudTrpcProvider>
		),
	],
	args: { chatId: "g-trip" },
} satisfies Meta<typeof ChatScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const GroupWithThreads: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const tabs = within(await canvas.findByRole("navigation"));
		const names = () =>
			tabs
				.getAllByRole("button")
				.map((button) => button.getAttribute("aria-label"))
				.filter((name) => !name?.startsWith("Close"));
		await expect(names()).toEqual([
			"Trip",
			"Your flight leaves 40 minutes later, running",
			"Where do we eat on Friday?",
		]);
		await userEvent.click(canvas.getByRole("button", { name: "New thread" }));
		await expect(
			await canvas.findByRole("heading", { name: "New thread in Trip" }),
		).toBeVisible();
		await expect(names()).toHaveLength(4);
		await expect(names().at(-1)).toBe("New thread");

		const box = () => canvas.findByRole("textbox", { name: "Prompt" });
		const menu = new File(["Pasta"], "menu.pdf", { type: "application/pdf" });
		await userEvent.type(await box(), "Which place has a table?");
		await userEvent.upload(fileInput(canvasElement), menu);
		await canvas.findByText(/^menu/);
		await userEvent.click(
			canvas.getByRole("button", { name: "Close New thread" }),
		);
		await expect(names()).toHaveLength(3);
		await userEvent.click(canvas.getByRole("button", { name: "New thread" }));
		await waitFor(async () =>
			expect(await box()).toHaveTextContent("Which place has a table?"),
		);
		await canvas.findByText(/^menu/);

		await userEvent.click(canvas.getByRole("button", { name: /^Trip/ }));
		await userEvent.upload(fileInput(canvasElement), menu);
		await canvas.findByText(/^menu/);
		await userEvent.click(tabs.getByRole("button", { name: "New thread" }));
		await userEvent.click(canvas.getByRole("button", { name: /^Trip/ }));
		await canvas.findByText(/^menu/);
	},
};

/** Enough to scroll, the last one the viewer's own. */
const LONG: ChatState = {
	...LOADED,
	messages: [
		...LOADED.messages,
		...Array.from({ length: 30 }, (_, n) => ({
			id: `long-${n}`,
			chatId: "g-trip",
			authorId: n === 29 ? LOADED.meId : "u2",
			text: `Point ${n + 1} for the trip`,
			at: new Date(NOW.getTime() - (31 - n) * 30_000).toISOString(),
		})),
	],
};

export const LongMainConversation: Story = {
	beforeEach: () => {
		useChatsBridge.getState().setStore({ ...STORE, state: LONG });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const list = async () => {
			const list = (await canvas.findByText("Point 3 for the trip")).closest(
				".overflow-y-auto",
			);
			if (!list) throw new Error("The messages do not scroll");
			return list;
		};
		const box = () => canvas.findByRole("textbox", { name: "Prompt" });
		const leaveAndReturn = async () => {
			for (const name of ["Where do we eat on Friday?", /^Trip/])
				await userEvent.click(canvas.getByRole("button", { name }));
		};
		const below = async () => {
			const { scrollHeight, scrollTop, clientHeight } = await list();
			return Math.round(scrollHeight - scrollTop - clientHeight);
		};
		await waitFor(async () => expect(await below()).toBe(0));
		await leaveAndReturn();
		await waitFor(async () => expect(await below()).toBe(0));
		// The button takes the pointer only while the message is hovered, which a test cannot do.
		await userEvent.click(
			canvas.getByRole("button", { name: "Edit message" }),
			{ pointerEventsCheck: 0 },
		);
		await waitFor(async () =>
			expect(await box()).toHaveTextContent("Point 30 for the trip"),
		);
		await waitFor(async () => expect(await box()).toHaveFocus());
		await userEvent.keyboard(" and home");
		(await list()).scrollTop = 200;
		await waitFor(async () => expect(await below()).toBeGreaterThan(200));
		// The place is kept from the scroll event, which comes with the next frame.
		await new Promise(requestAnimationFrame);
		await leaveAndReturn();
		await expect((await list()).scrollTop).toBe(200);
		await expect(canvas.getByText("Editing message")).toBeVisible();
		await waitFor(async () =>
			expect(await box()).toHaveTextContent("Point 30 for the trip and home"),
		);
	},
};

export const EventsOpenTheThreadList: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("I put the open points here as threads."),
		).toBeVisible();
		const line = canvas.getByRole("button", {
			name: "Trip · 3 events · 1 handled · 1 running · 1 waiting",
		});
		await userEvent.click(line);
		await within(document.body).findByRole("dialog", { name: "Threads" });
		await userEvent.click(line);
		await waitFor(() =>
			expect(within(document.body).queryByRole("dialog")).toBeNull(),
		);
		await userEvent.click(line);
		const list = within(
			await within(document.body).findByRole("dialog", { name: "Threads" }),
		);
		await userEvent.click(
			await list.findByRole("button", { name: /^The gate changed/ }),
		);
		await expect(
			await canvas.findByRole("button", { name: "The gate changed to B14" }),
		).toHaveAttribute("aria-current", "page");
	},
};

export const LinkOpensTheThread: Story = {
	args: { chatId: LINKED_CHAT },
	beforeEach: () => {
		useChatsBridge.getState().setStore({ ...STORE, state: WITH_LINK });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("link", { name: "the dinner thread" }),
		);
		await expect(
			await canvas.findByRole("button", { name: "Where do we eat on Friday?" }),
		).toHaveAttribute("aria-current", "page");
		await expect(await canvas.findByText("Perfect, take it.")).toBeVisible();
	},
};

export const LinkFromOutside: Story = {
	args: { linkedThreadId: GROUP_PERSONS, onThreadShown: fn() },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "Where do we eat on Friday?" }),
		).toHaveAttribute("aria-current", "page");
		await expect(args.onThreadShown).toHaveBeenCalledTimes(1);
	},
};

const notFound = () =>
	Promise.reject(new ApiError(404, "not_found", "Thread not found"));
const openGone = fn(notFound);

export const LinkToAThreadThatIsGone: Story = {
	args: { linkedThreadId: "th-gone", onThreadShown: fn() },
	beforeEach: () => {
		openGone.mockClear();
		useChatsBridge.getState().setStore({
			...STORE,
			threadSync: { ...STORE.threadSync, open: openGone, look: notFound },
		});
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() => expect(openGone).toHaveBeenCalledWith("th-gone"));
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Trip" })).toHaveAttribute(
				"aria-current",
				"page",
			),
		);
		await expect(
			canvas.getByText("I put the open points here as threads."),
		).toBeVisible();
		await expect(canvas.queryByRole("button", { name: "Thread" })).toBeNull();
		await expect(canvas.queryByText("Couldn't load the thread.")).toBeNull();
	},
};

export const TaskInItsTab: Story = {
	args: { chatId: "g-me" },
	beforeEach: () => {
		const { overrides } = useHotkeyOverridesStore.getState();
		useHotkeyOverridesStore.setState({ overrides: {} });
		taskActions.start.mockClear();
		useThreadTabsStore.setState({
			open: { [chatTabsKey(LOADED.meId, "g-me")]: [TASK_THREAD] },
			active: { [chatTabsKey(LOADED.meId, "g-me")]: TASK_THREAD },
		});
		return () => useHotkeyOverridesStore.setState({ overrides });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const tab = { name: "Fix the login redirect" };
		await expect(await canvas.findByRole("button", tab)).toHaveAttribute(
			"aria-current",
			"page",
		);
		await expect(useThreadTabsStore.getState().open).toEqual({
			[chatTabsKey(LOADED.meId, "g-me")]: [taskTab(TASK_ID)],
		});
		const tabs = within(canvas.getByRole("navigation"));
		await userEvent.click(tabs.getByRole("button", { name: "Juniper" }));
		await userEvent.click(
			canvas.getByRole("button", { name: "Toggle Right Sidebar" }),
		);
		const panel = async () => within(await canvas.findByRole("complementary"));
		await userEvent.click(
			await (await panel()).findByRole("button", { name: /^Tasks/ }),
		);
		await userEvent.click(
			await (await panel()).findByText("Fix the login redirect"),
		);
		await (await panel()).findByRole("textbox", { name: "Prompt" });
		await userEvent.click(
			canvas.getByRole("button", { name: "Open in a tab" }),
		);
		await waitFor(() =>
			expect(canvas.getAllByRole("textbox", { name: "Prompt" })).toHaveLength(
				1,
			),
		);
		await (await panel()).findByText("Fix the login redirect");

		const choose = async (name: RegExp) => {
			await userEvent.click(canvas.getByRole("button", { name: "More" }));
			await userEvent.click(
				await within(document.body).findByRole("menuitem", { name }),
			);
		};
		await choose(/^Ask .* to restart$/);
		await expect(taskActions.start).toHaveBeenCalledWith(TASK_ID);
		await choose(/^Delete task$/);
		await expect(taskActions.remove).toHaveBeenCalledWith(TASK_ID);
		await waitFor(() => expect(canvas.queryByRole("button", tab)).toBeNull());

		(await panel()).getAllByRole("button")[0]?.focus();
		pressHotkey(PLATFORM === "mac" ? "NEW_CHAT" : "NEW_GROUP");
		await canvas.findByRole("button", { name: "New thread", current: "page" });
	},
};

const sideTabs = (canvasElement: HTMLElement) =>
	[
		...canvasElement.querySelectorAll(
			'[data-pane-area="right"] [data-tab-slot]',
		),
	].map((tab) => tab.textContent);

const expectPageFillsSidebar = (canvasElement: HTMLElement) => {
	const slide = canvasElement.querySelector("[data-sidebar-slide]");
	const page = slide?.querySelector("aside[aria-label]");
	return waitFor(() =>
		expect(slide?.clientWidth).toBeLessThan((page?.clientWidth ?? 0) + 24),
	);
};

export const InTheTitleBar: Story = {
	args: { chatId: "g-me" },
	decorators: [
		(Story) => (
			<InTheWindow>
				<Story />
			</InTheWindow>
		),
	],
	beforeEach: () => {
		useThreadTabsStore.setState({
			open: {
				[chatTabsKey(LOADED.meId, "g-me")]: [ASKS, taskTab(TASK_ID), PERSONS],
			},
			active: { [chatTabsKey(LOADED.meId, "g-me")]: PERSONS },
		});
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const bar = within(await canvas.findByTestId("title-bar"));
		await bar.findByRole("navigation", { name: "Threads" });
		await userEvent.click(
			bar.getByRole("button", { name: "Toggle Right Sidebar" }),
		);
		await waitFor(() => expect(sideTabs(canvasElement)).toEqual(["New Tab"]));
		await expect(
			bar.queryByRole("button", { name: "Toggle Right Sidebar" }),
		).toBeNull();
		const left = (element: Element | null | undefined) =>
			Math.round(element?.getBoundingClientRect().left ?? -1);
		await waitFor(() =>
			expect(left(canvas.getByTestId("title-bar").nextElementSibling)).toBe(
				left(canvasElement.querySelector("[data-sidebar-slide]")),
			),
		);
		await expectPageFillsSidebar(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: /^Tasks/ }),
		);
		await waitFor(() => expect(sideTabs(canvasElement)).toEqual(["Tasks"]));
		await expectPageFillsSidebar(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "New tab" }));
		await waitFor(() =>
			expect(sideTabs(canvasElement)).toEqual(["Tasks", "New Tab"]),
		);
		pressHotkey("CLOSE_PANE");
		await waitFor(() => expect(sideTabs(canvasElement)).toEqual(["Tasks"]));
		await userEvent.click(canvas.getByRole("button", { name: "Expand" }));
		await waitFor(() =>
			expect(
				canvas.getByTestId("title-bar").querySelector("header"),
			).toHaveClass("hidden"),
		);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Restore width" }),
		);
		await waitFor(() =>
			expect(bar.getByRole("navigation", { name: "Threads" })).toBeVisible(),
		);
		pressHotkey("TOGGLE_RIGHT_SIDEBAR_FOCUS");
		await waitFor(() =>
			expect(canvas.getByRole("textbox", { name: "Prompt" })).toHaveFocus(),
		);
	},
};

const PANEL_ON_TASKS = {
	isOpen: true,
	layout: {
		version: 1 as const,
		activeTabId: "tasks",
		tabs: [
			{
				id: "tasks",
				createdAt: 0,
				activePaneId: "tasks",
				layout: { type: "pane" as const, paneId: "tasks" },
				panes: {
					tasks: {
						id: "tasks",
						kind: "tasks",
						data: { kind: "tasks" as const },
					},
				},
			},
		],
	},
};

export const FullScreenHidesTheChat: Story = {
	...InTheTitleBar,
	beforeEach: () => {
		const key = chatTabsKey(LOADED.meId, "g-me");
		useThreadTabsStore.setState({ open: { [key]: [PERSONS] }, active: {} });
		useChatSidePanelStore.setState({ chats: { [key]: PANEL_ON_TASKS } });
		reads.view.mockClear();
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const header = () =>
			canvas.getByTestId("title-bar").querySelector("header");
		await waitFor(() =>
			expect(reads.view).toHaveBeenLastCalledWith(
				expect.objectContaining({ groupId: "g-me" }),
			),
		);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Expand" }),
		);
		await waitFor(() => expect(header()).toHaveClass("hidden"));
		await expect(reads.view).toHaveBeenLastCalledWith(
			expect.objectContaining({ groupId: null }),
		);
		await userEvent.click(await canvas.findByText("Fix the login redirect"));
		await userEvent.click(
			await canvas.findByRole("button", { name: "Open in a tab" }),
		);
		await waitFor(() => expect(header()).not.toHaveClass("hidden"));
		await expect(
			await canvas.findByRole("button", {
				name: "Fix the login redirect",
				current: "page",
			}),
		).toBeVisible();
	},
};

export const LinkToATaskInTheCenter: Story = {
	args: { chatId: "g-me", initialTaskId: TASK_ID },
	beforeEach: () => {
		const key = chatTabsKey(LOADED.meId, "g-me");
		useThreadTabsStore.setState({
			open: { [key]: [taskTab(TASK_ID)] },
			active: { [key]: taskTab(TASK_ID) },
		});
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("textbox", { name: "Prompt" });
		await expect(canvas.queryByRole("complementary")).toBeNull();
	},
};
