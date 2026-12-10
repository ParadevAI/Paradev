import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Chat, ChatState } from "@superset/chats-core";
import type { ContextType } from "react";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { NewTaskDialog } from "./NewTaskDialog";

const CHAT: Chat = {
	id: "g",
	title: "Launch week",
	kind: "group",
	memberIds: ["u1", "u2"],
	ownerIds: ["u1"],
	devIds: ["gm"],
};

const STATE: ChatState = {
	meId: "u1",
	members: {
		u1: { id: "u1", name: "Harshith" },
		u2: { id: "u2", name: "Priya" },
	},
	devs: {
		gm: {
			id: "gm",
			kind: "group",
			name: "Wren",
			color: "#333333",
			ownerId: null,
			description: "",
		},
	},
	chats: [CHAT],
	messages: [],
	tasks: [],
	apps: [],
};

const NO_HOST = {
	machineId: "story-machine",
	activeHostUrl: null,
} as NonNullable<ContextType<typeof LocalHostServiceContext>>;

const dialog = () => within(document.body).findByRole("dialog");

const meta = {
	component: NewTaskDialog,
	decorators: [
		(Story) => (
			<LocalHostServiceContext.Provider value={NO_HOST}>
				<Story />
			</LocalHostServiceContext.Provider>
		),
	],
	args: {
		state: STATE,
		chat: CHAT,
		now: new Date("2026-11-18T08:00:00.000Z"),
		initial: { title: "", description: "" },
		onOpenChange: fn(),
		onCreate: fn(async () => "t1"),
		onImport: fn(async () => "t1"),
		onCreated: fn(),
	},
} satisfies Meta<typeof NewTaskDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		await expect(
			within(element).getByRole("button", { name: "Add task" }),
		).toBeDisabled();
	},
};

export const DetailsOverTwoLines: Story = {
	args: { initial: { title: "Fix the flaky relay test", description: "" } },
	play: async ({ args }) => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		const body = within(element);
		await userEvent.click(body.getByRole("textbox", { name: "Prompt" }));
		await userEvent.keyboard("Fails once in ten runs{Enter}Only on CI");
		await expect(args.onCreate).not.toHaveBeenCalled();
		await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
		await waitFor(() =>
			expect(args.onCreate).toHaveBeenCalledWith(
				expect.objectContaining({
					title: "Fix the flaky relay test",
					description: expect.stringMatching(
						/^Fails once in ten runs\n+Only on CI$/,
					),
				}),
			),
		);
		await expect(args.onCreate).toHaveBeenCalledTimes(1);
	},
};

export const ShortcutFromTitle: Story = {
	args: { initial: { title: "Fix the flaky relay test", description: "" } },
	play: async ({ args }) => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		await userEvent.click(
			within(element).getByPlaceholderText("What needs doing"),
		);
		await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
		await waitFor(() => expect(args.onCreate).toHaveBeenCalledTimes(1));
	},
};
