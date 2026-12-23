import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { fromBootstrap } from "@superset/chats-sync";
import { apiThread, bootstrap } from "@superset/chats-sync/test-fixtures";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	NOW,
	OWN_TRIGGERS,
	STATE,
	SUPPORT_EVENTS,
	TRIGGERS,
} from "../../fixtures";
import type { ChatTrigger } from "../../types";
import { TriggerPage } from "./TriggerPage";

const pause = fn();
const ownTriggers = fn(() => OWN_TRIGGERS);

const answering =
	(answers: StoryCloudAnswers = {}): Decorator =>
	(Story) => (
		<StoryCloudTrpcProvider
			answers={{
				"chats.devAutomations.pause": pause,
				"chats.devAutomations.list": ownTriggers,
				"chats.devAutomations.eventsForChat": () => ({
					events: SUPPORT_EVENTS,
					nextCursor: null,
				}),
				...answers,
			}}
		>
			<div className="flex h-[720px] w-[400px] flex-col bg-background">
				<Story />
			</div>
		</StoryCloudTrpcProvider>
	);

const trigger = (id: string): ChatTrigger => {
	const found = TRIGGERS.triggers.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`The fixture has no trigger ${id}`);
	return found;
};

const meta = {
	component: TriggerPage,
	beforeEach: () => freezeTime(NOW),
	args: {
		chatId: "g-me",
		trigger: trigger("auto-support"),
		state: STATE,
		now: NOW,
		subscribe: null,
		onChanged: fn(),
		onOpenTask: fn(),
		onShowMessage: fn(),
		onTellDev: fn(),
		onBack: fn(),
		onClose: fn(),
	},
} satisfies Meta<typeof TriggerPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OwnTrigger: Story = {
	decorators: [answering()],
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("New message in #support · Acme"),
		).toBeVisible();
		await expect(
			await canvas.findByText(/File real bugs in Linear/),
		).toBeVisible();
		await userEvent.click(
			await canvas.findByRole("button", {
				name: /A customer asks for a refund.*Told the chat · Priya · This is over/,
			}),
		);
		await expect(args.onShowMessage).toHaveBeenCalledWith("message-e-told");
		await expect(
			canvas.getByRole("link", { name: /change the email/ }),
		).toHaveAttribute("href", SUPPORT_EVENTS[2]?.link);
		await expect(
			canvas.queryByRole("button", { name: /The export never ends/ }),
		).toBeNull();

		const box = canvas.getByRole("textbox", {
			name: "Tell Juniper to change this trigger",
		});
		await userEvent.type(box, "Only on weekdays{Enter}");
		await expect(args.onTellDev).toHaveBeenCalledWith(
			"Trigger “Watch #support”: Only on weekdays",
		);
		await waitFor(() => expect(box).toHaveValue(""));

		await userEvent.click(
			canvas.getByRole("button", { name: "Actions for Watch #support" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("menuitem", { name: "Pause" }),
		);
		await expect(pause).toHaveBeenCalledWith({ id: "auto-support" });
		await waitFor(() => expect(args.onChanged).toHaveBeenCalled());
	},
};

export const EventsWithThreads: Story = {
	decorators: [answering()],
	args: {
		state: {
			...STATE,
			threads: fromBootstrap(
				bootstrap({
					threads: [
						apiThread({
							id: "th-email",
							automationId: "auto-support",
							automationRunId: "e-did",
						}),
					],
				}),
			).threads,
		},
		onOpenThread: fn(),
	},
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: /change the email/,
			}),
		);
		await expect(args.onOpenThread).toHaveBeenCalledWith("th-email");
	},
};

export const PausedSchedule: Story = {
	decorators: [answering()],
	args: { trigger: trigger("auto-morning") },
};

export const SomeoneElsesDev: Story = {
	decorators: [answering()],
	args: {
		trigger: { ...trigger("auto-support"), canChange: false },
		onTellDev: undefined,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("The invoice page is empty"),
		).toBeVisible();
		await expect(canvas.queryByRole("textbox")).toBeNull();
		await expect(
			canvas.queryByRole("button", { name: /^Actions for/ }),
		).toBeNull();
		await expect(ownTriggers).not.toHaveBeenCalled();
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
		await expect(
			await within(canvasElement).findByText("Nothing came in yet."),
		).toBeVisible();
	},
};

export const InstructionsThatDoNotLoad: Story = {
	decorators: [
		answering({
			"chats.devAutomations.list": () => {
				throw new Error("offline");
			},
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Couldn't load the instructions."),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Try again" }),
		).toBeEnabled();
	},
};
