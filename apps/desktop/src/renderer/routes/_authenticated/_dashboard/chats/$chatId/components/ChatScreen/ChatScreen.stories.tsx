import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryLocalHostService } from "renderer/lib/storybook/StoryLocalHostService";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, within } from "storybook/test";
import type { ChatsStore } from "../../../hooks/useChatsStore";
import { useChatsBridge } from "../../../stores/chatsBridge";
import {
	chatTabsKey,
	useThreadTabsStore,
} from "../../../stores/threadTabsStore";
import {
	chats,
	GROUP_PERSONS,
	GROUP_TRIGGERS,
	LOADED,
	NOW,
	talk,
	threadSync,
} from "../ThreadConversation/fixtures";
import { ChatScreen } from "./ChatScreen";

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
