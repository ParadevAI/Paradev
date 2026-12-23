import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ChatState } from "@superset/chats-core";
import { ApiError } from "@superset/chats-sync";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryLocalHostService } from "renderer/lib/storybook/StoryLocalHostService";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { MAIN_CONVERSATION } from "../../../constants";
import type { ChatsStore } from "../../../hooks/useChatsStore";
import { useChatsBridge } from "../../../stores/chatsBridge";
import {
	chatTabsKey,
	taskTab,
	useThreadTabsStore,
} from "../../../stores/threadTabsStore";
import {
	chats,
	GROUP_PERSONS,
	GROUP_TRIGGERS,
	LOADED,
	NOW,
	TASK_ID,
	TASK_THREAD,
	talk,
	taskActions,
	threadSync,
} from "../ThreadConversation/fixtures";
import { ChatScreen } from "./ChatScreen";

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
		reads: { view: fn() },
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
		return () => {
			useChatsBridge.getState().setStore(null);
			useThreadTabsStore.setState({ open: {}, active: {} });
			unfreeze();
		};
	},
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider answers={{}}>
				<StoryLocalHostService>
					<StoryRouter>
						<div className="flex h-[640px] w-[900px] bg-background">
							<Story />
						</div>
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
			"Your flight leaves 40 minutes later",
			"Where do we eat on Friday?",
		]);
		await userEvent.click(canvas.getByRole("button", { name: "New thread" }));
		await expect(
			await canvas.findByRole("heading", { name: "New thread in Trip" }),
		).toBeVisible();
		await expect(names()).toHaveLength(4);
		await expect(names().at(-1)).toBe("New thread");
	},
};

export const EventsOpenTheThreadList: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("I put the open points here as threads."),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", {
				name: "Trip · 3 events · 1 handled · 1 running · 1 waiting",
			}),
		);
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

export const NotificationOpensTheMainConversation: Story = {
	args: { linkedThreadId: MAIN_CONVERSATION, onThreadShown: fn() },
	beforeEach: () => {
		useThreadTabsStore.setState({
			active: { [chatTabsKey(LOADED.meId, "g-trip")]: GROUP_PERSONS },
		});
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() => expect(args.onThreadShown).toHaveBeenCalledTimes(1));
		await expect(
			canvas.getByText("I put the open points here as threads."),
		).toBeVisible();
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
		taskActions.start.mockClear();
		useThreadTabsStore.setState({
			open: { [chatTabsKey(LOADED.meId, "g-me")]: [TASK_THREAD] },
			active: { [chatTabsKey(LOADED.meId, "g-me")]: TASK_THREAD },
		});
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
	},
};
