import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	NOW,
	STATE,
	SUPPORT_EVENTS,
	TASK_EVENTS,
	TRIGGERS,
} from "../../fixtures";
import { ChatTriggersPage } from "./ChatTriggersPage";

const pause = fn();
const remove = fn();
const events = fn((input: unknown) => ({
	events:
		(input as { triggerId: string }).triggerId === "tasks"
			? TASK_EVENTS
			: SUPPORT_EVENTS,
	nextCursor: null as number | null,
}));

const answering =
	(answers: StoryCloudAnswers): Decorator =>
	(Story) => (
		<StoryCloudTrpcProvider
			answers={{
				"chats.devAutomations.pause": pause,
				"chats.devAutomations.delete": remove,
				"chats.devAutomations.eventsForChat": events,
				...answers,
			}}
		>
			<div className="flex w-80 flex-col gap-4 bg-background py-4">
				<Story />
			</div>
		</StoryCloudTrpcProvider>
	);

const devs = Object.values(STATE.devs);
const ownDevs = devs.filter(({ id }) => id === "m-me");

const meta = {
	component: ChatTriggersPage,
	beforeEach: () => freezeTime(NOW),
	args: {
		chatId: "g-me",
		state: STATE,
		list: TRIGGERS,
		hasLoadError: false,
		onReload: fn(),
		devs: ownDevs,
		scope: null,
		devName: "Juniper",
		now: NOW,
		subscribe: null,
		onOpenTask: fn(),
		onShowMessage: fn(),
		onManageAccounts: fn(),
	},
} satisfies Meta<typeof ChatTriggersPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const openMenu = async (canvasElement: HTMLElement, name: string) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: `Actions for ${name}` }),
	);
	return within(await within(document.body).findByRole("menu"));
};

const openRow = (canvasElement: HTMLElement, name: RegExp) =>
	userEvent.click(within(canvasElement).getByRole("button", { name }));

export const RowsWithToday: Story = {
	decorators: [answering({})],
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				"Events go to Juniper. It messages you only when someone's needed.",
			),
		).toBeVisible();
		const rows = canvas.getAllByRole("listitem");
		await expect(rows.map((row) => row.textContent)).toEqual([
			"Watch #supportSlack · Acme · 12 today",
			"Morning summary of open pull requestsDaily at 9:00 AM · Paused",
			"Task updatesComments on tasks · 2 today",
		]);
		await expect(
			canvas.queryByRole("button", { name: "Actions for Task updates" }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Manage connected accounts" }),
		);
		await expect(args.onManageAccounts).toHaveBeenCalledOnce();

		const menu = await openMenu(canvasElement, "Watch #support");
		await userEvent.click(menu.getByRole("menuitem", { name: "Pause" }));
		await expect(pause).toHaveBeenCalledWith({ id: "auto-support" });
		await waitFor(() => expect(args.onReload).toHaveBeenCalled());
	},
};

export const InAGroupOfDevs: Story = {
	decorators: [answering({})],
	args: { devs },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Events go to the Dev that owns the trigger."),
		).toBeVisible();
		await expect(
			canvas.getByText("Trip · Slack · Trip deals · +2 more · 1 today"),
		).toBeVisible();
		await expect(canvas.getByText("Comments on tasks · 3 today")).toBeVisible();
		await openRow(canvasElement, /^Task updates/);
		await expect(
			await canvas.findByText("Handled · Priya · Trip"),
		).toBeVisible();
	},
};

export const AsksBeforeRemoving: Story = {
	decorators: [answering({})],
	play: async ({ canvasElement }) => {
		const menu = await openMenu(
			canvasElement,
			"Morning summary of open pull requests",
		);
		await waitFor(() =>
			expect(menu.getByRole("menuitem", { name: "Resume" })).toBeVisible(),
		);
		await userEvent.click(menu.getByRole("menuitem", { name: "Remove" }));
		const dialog = await within(document.body).findByRole("alertdialog", {
			name: "Remove Morning summary of open pull requests?",
		});
		await expect(remove).not.toHaveBeenCalled();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Remove" }),
		);
		await expect(remove).toHaveBeenCalledWith({ id: "auto-morning" });
	},
};

export const ReadOnlyForOthers: Story = {
	decorators: [answering({})],
	args: {
		list: {
			...TRIGGERS,
			triggers: TRIGGERS.triggers.map((trigger) => ({
				...trigger,
				canChange: false,
			})),
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: /^Actions for/ }),
		).toBeNull();
	},
};

export const Events: Story = {
	decorators: [answering({})],
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await openRow(canvasElement, /^Watch #support/);
		await expect(canvas.getByText("New message in #support")).toBeVisible();
		const told = await canvas.findByRole("button", {
			name: /A customer asks for a refund/,
		});
		await expect(told).toHaveTextContent("Told the chat · Priya");
		await expect(told).toHaveTextContent("someone needs to approve it");
		await expect(
			canvas
				.getAllByRole("listitem")
				.map((row) => row.querySelector("time")?.dateTime),
		).toEqual(SUPPORT_EVENTS.map(({ at }) => at.toISOString()));
		await userEvent.click(told);
		await expect(args.onShowMessage).toHaveBeenCalledWith("message-e-told");
		await expect(
			canvas.getByRole("link", { name: /change the email/ }),
		).toHaveAttribute("href", SUPPORT_EVENTS[2]?.link);
		await expect(
			canvas.queryByRole("button", { name: /The export never ends/ }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Back to triggers" }),
		);
		await expect(canvas.getByText("Slack · Acme · 12 today")).toBeVisible();
	},
};

export const TaskUpdatesOpenTheTask: Story = {
	decorators: [answering({})],
	play: async ({ canvasElement, args }) => {
		await openRow(canvasElement, /^Task updates/);
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: /Ask the hotel/,
			}),
		);
		await expect(args.onOpenTask).toHaveBeenCalledWith("t-hotel");
	},
};

export const OlderEvents: Story = {
	decorators: [
		answering({
			"chats.devAutomations.eventsForChat": (input) => {
				const { cursor = 0 } = input as { cursor?: number };
				return {
					events: SUPPORT_EVENTS.slice(cursor, cursor + 3),
					nextCursor: cursor === 0 ? 3 : null,
				};
			},
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await openRow(canvasElement, /^Watch #support/);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Show older events" }),
		);
		await expect(
			await canvas.findByText("The export never ends"),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Show older events" }),
		).toBeNull();
	},
};

export const NoEvents: Story = {
	decorators: [
		answering({
			"chats.devAutomations.eventsForChat": () => ({
				events: [],
				nextCursor: null,
			}),
		}),
	],
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^Watch #support/);
		await expect(
			await within(canvasElement).findByText("Nothing came in yet."),
		).toBeVisible();
	},
};

export const Empty: Story = {
	decorators: [answering({})],
	args: { list: { triggers: [], taskUpdates: [] } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("No triggers yet")).toBeVisible();
		await expect(canvas.getByText("Comments on tasks · 0 today")).toBeVisible();
	},
};

export const Loading: Story = {
	decorators: [answering({})],
	args: { list: undefined },
};

export const Failed: Story = {
	decorators: [answering({})],
	args: { list: undefined, hasLoadError: true },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Try again" }),
		);
		await expect(args.onReload).toHaveBeenCalledOnce();
	},
};
