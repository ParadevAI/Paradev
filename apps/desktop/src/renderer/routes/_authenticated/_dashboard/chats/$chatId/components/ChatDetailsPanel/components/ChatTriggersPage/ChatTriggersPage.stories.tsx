import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AUTOMATIONS, NOW, STATE } from "../../fixtures";
import { ChatTriggersPage } from "./ChatTriggersPage";

const pause = fn();
const remove = fn();

const answering =
	(answers: StoryCloudAnswers): Decorator =>
	(Story) => (
		<StoryCloudTrpcProvider answers={answers}>
			<div className="w-80 bg-background py-4">
				<Story />
			</div>
		</StoryCloudTrpcProvider>
	);

const meta = {
	component: ChatTriggersPage,
	decorators: [
		answering({
			"chats.devAutomations.pause": pause,
			"chats.devAutomations.delete": remove,
		}),
	],
	args: {
		automations: AUTOMATIONS,
		hasLoadError: false,
		onReload: fn(),
		devs: Object.values(STATE.devs),
		meId: STATE.meId,
		named: true,
		devName: "Juniper",
		now: NOW,
	},
} satisfies Meta<typeof ChatTriggersPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const row = (canvasElement: HTMLElement, name: string) =>
	within(within(canvasElement).getByRole("listitem", { name }));

const openMenu = async (canvasElement: HTMLElement, name: string) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: `Actions for ${name}` }),
	);
	return within(await within(document.body).findByRole("menu"));
};

export const ActiveAndPaused: Story = {
	play: async ({ canvasElement, args }) => {
		const support = row(canvasElement, "Watch #support");
		await expect(support.getByText("New message in #support")).toBeVisible();
		await expect(support.getByText("Active")).toBeVisible();
		await expect(support.getByText("Made by Juniper")).toBeVisible();
		await expect(
			support.getByText("Last run worked, 2 hours ago"),
		).toBeVisible();
		const morning = row(canvasElement, "Morning summary of open pull requests");
		await expect(morning.getByText("Paused")).toBeVisible();
		await expect(morning.getByText("Made by you")).toBeVisible();
		await expect(
			morning.getByText("Last run failed, 2 days ago"),
		).toBeVisible();

		const menu = await openMenu(canvasElement, "Watch #support");
		await userEvent.click(menu.getByRole("menuitem", { name: "Pause" }));
		await expect(pause).toHaveBeenCalledWith({ id: "auto-support" });
		await waitFor(() => expect(args.onReload).toHaveBeenCalled());
	},
};

export const AsksBeforeDeleting: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openMenu(
			canvasElement,
			"Morning summary of open pull requests",
		);
		await waitFor(() =>
			expect(menu.getByRole("menuitem", { name: "Resume" })).toBeVisible(),
		);
		await userEvent.click(menu.getByRole("menuitem", { name: "Delete" }));
		const dialog = await within(document.body).findByRole("alertdialog", {
			name: "Delete Morning summary of open pull requests?",
		});
		await expect(remove).not.toHaveBeenCalled();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Delete" }),
		);
		await expect(remove).toHaveBeenCalledWith({ id: "auto-morning" });
	},
};

export const ReadOnlyForOthers: Story = {
	args: {
		automations: AUTOMATIONS.map((automation) => ({
			...automation,
			canChange: false,
		})),
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("button")).toBeNull();
	},
};

export const RunningAndWaiting: Story = {
	args: {
		named: false,
		automations: AUTOMATIONS.slice(0, 2).map((automation, index) => ({
			...automation,
			enabled: true,
			lastRun: {
				at: NOW,
				status: index === 0 ? "running" : "queued",
				error: null,
			},
		})),
	},
};

export const Empty: Story = { args: { automations: [] } };

export const Loading: Story = { args: { automations: undefined } };

export const Failed: Story = {
	args: { automations: undefined, hasLoadError: true },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Try again" }),
		);
		await expect(args.onReload).toHaveBeenCalledOnce();
	},
};
