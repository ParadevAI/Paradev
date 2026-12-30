import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { STATE, TRIGGERS } from "../../fixtures";
import { ChatTriggersPage } from "./ChatTriggersPage";

const pause = fn();
const remove = fn();

const devs = Object.values(STATE.devs);
const ownDevs = devs.filter(({ id }) => id === "m-me");

const meta = {
	component: ChatTriggersPage,
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider
				answers={{
					"chats.devAutomations.pause": pause,
					"chats.devAutomations.delete": remove,
				}}
			>
				<div className="w-[400px] bg-background py-4">
					<Story />
				</div>
			</StoryCloudTrpcProvider>
		),
	],
	args: {
		list: TRIGGERS,
		hasLoadError: false,
		onReload: fn(),
		devs: ownDevs,
		scope: null,
		devName: "Juniper",
		onOpen: fn(),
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

export const ActiveThenPaused: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getAllByRole("listitem").map((row) => row.textContent),
		).toEqual([
			"Watch #support12 todayNew message in #supportJuniper",
			"Task updates2 todayComments on tasks",
			"Morning summary of open pull requestsDaily at 9:00 AMJuniper",
		]);
		await expect(
			canvas.queryByRole("button", { name: "Actions for Task updates" }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: /^Watch #support/ }),
		);
		await expect(args.onOpen).toHaveBeenCalledWith("auto-support");

		const menu = await openMenu(canvasElement, "Watch #support");
		await userEvent.click(menu.getByRole("menuitem", { name: "Pause" }));
		await expect(pause).toHaveBeenCalledWith({ id: "auto-support" });
		await waitFor(() => expect(args.onReload).toHaveBeenCalled());
		await expect(args.onOpen).toHaveBeenCalledOnce();
	},
};

export const InAGroupOfDevs: Story = {
	args: { devs },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("listitem", {
				name: "Tell the group about new flight deals",
			}),
		).toHaveTextContent(/1 today\+2 moreNew message in #flight-dealsTrip$/);
		await userEvent.click(
			canvas.getByRole("button", { name: /^Task updates 3 today/ }),
		);
		await expect(args.onOpen).toHaveBeenCalledWith("tasks");
	},
};

export const AsksBeforeRemoving: Story = {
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

export const Empty: Story = {
	args: { list: { triggers: [], taskUpdates: [] } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("No triggers yet")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: /^Task updates 0 today/ }),
		).toBeVisible();
	},
};

export const Loading: Story = { args: { list: undefined } };

export const Failed: Story = {
	args: { list: undefined, hasLoadError: true },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Try again" }),
		);
		await expect(args.onReload).toHaveBeenCalledOnce();
	},
};
