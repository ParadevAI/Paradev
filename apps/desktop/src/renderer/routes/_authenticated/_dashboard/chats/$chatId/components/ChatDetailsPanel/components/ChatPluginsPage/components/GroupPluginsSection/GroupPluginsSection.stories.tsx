import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	type GroupDevPlugin,
	GroupPluginsSection,
} from "./GroupPluginsSection";

const DEV_ID = "dev-launch";
const [ME, PRIYA] = ["person-me", "person-priya"];

const lent = (
	app: string,
	userId: string,
	userName: string,
): GroupDevPlugin => ({ devId: DEV_ID, app, userId, userName });

const meta = {
	component: GroupPluginsSection,
	decorators: [
		(Story) => (
			<div className="w-80 bg-background px-4 py-6">
				<Story />
			</div>
		),
	],
	args: {
		dev: {
			id: DEV_ID,
			kind: "group",
			name: "Launch",
			color: "#2F6F6A",
			ownerId: null,
			description: "The Dev of Launch",
		},
		named: true,
		meId: ME,
		isGroupOwner: false,
		inUse: [lent("linear", PRIYA, "Priya"), lent("notion", ME, "Harshith")],
		own: [
			{ name: "github", displayName: "GitHub", accounts: ["harshith"] },
			{ name: "linear", displayName: "Linear", accounts: ["harshith@a.test"] },
			{ name: "notion", displayName: "Notion", accounts: ["harshith@a.test"] },
		],
		hasLoadError: false,
		onRetryLoad: fn(),
		onGetMorePlugins: fn(),
		onTurnOn: fn(async (_app: string) => null),
		onTurnOff: fn(async (_app: string) => null),
	},
} satisfies Meta<typeof GroupPluginsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

const toggle = (canvasElement: HTMLElement, name: RegExp) =>
	within(canvasElement).getByRole("switch", { name });
const dialog = () => within(document.body).findByRole("alertdialog");
const noDialog = () =>
	waitFor(() =>
		expect(within(document.body).queryByRole("alertdialog")).toBeNull(),
	);

/** Everybody sees whose plugin is in use; a member turns off only their own. */
export const Member: Story = {
	play: async ({ canvasElement, args }) => {
		const priyas = toggle(canvasElement, /Linear.*Priya's/);
		await expect(priyas).toBeChecked();
		await expect(priyas).toBeDisabled();
		const mine = toggle(canvasElement, /Notion.*Yours/);
		await userEvent.click(mine);
		await expect(args.onTurnOff).toHaveBeenCalledWith("notion");
	},
};

export const GroupOwnerTurnsOffAnothers: Story = {
	args: { isGroupOwner: true },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(toggle(canvasElement, /Linear.*Priya's/));
		await expect(args.onTurnOff).toHaveBeenCalledWith("linear");
	},
};

export const SaysWhatItSharesBeforeTurningOn: Story = {
	render: (args) => {
		const [inUse, setInUse] = useState(args.inUse);
		return (
			<GroupPluginsSection
				{...args}
				inUse={inUse}
				onTurnOn={async (app) => {
					setInUse([...(inUse ?? []), lent(app, ME, "Harshith")]);
					return args.onTurnOn(app);
				}}
			/>
		);
	},
	play: async ({ canvasElement, args }) => {
		await userEvent.click(toggle(canvasElement, /GitHub/));
		const asked = await dialog();
		await expect(asked).toHaveTextContent(
			"Everyone in this group can then have Launch act as you in GitHub",
		);
		await userEvent.click(
			within(asked).getByRole("button", { name: "Cancel" }),
		);
		await noDialog();
		await expect(args.onTurnOn).not.toHaveBeenCalled();
		await expect(toggle(canvasElement, /GitHub/)).not.toBeChecked();

		await userEvent.click(toggle(canvasElement, /GitHub/));
		await userEvent.click(
			within(await dialog()).getByRole("button", { name: "Turn on" }),
		);
		await expect(args.onTurnOn).toHaveBeenCalledWith("github");
		await noDialog();
		await waitFor(() =>
			expect(toggle(canvasElement, /GitHub.*Yours/)).toBeChecked(),
		);
	},
};

export const TurningOnParadev: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(toggle(canvasElement, /Paradev/));
		await expect(await dialog()).toHaveTextContent(
			"act as you in Paradev: on your computers, in your projects and on your bill",
		);
	},
};

export const NothingOn: Story = {
	args: { inUse: [], own: [] },
	play: async ({ canvasElement, args }) => {
		await expect(within(canvasElement).getAllByRole("switch")).toHaveLength(1);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Get more plugins" }),
		);
		await expect(args.onGetMorePlugins).toHaveBeenCalledOnce();
	},
};

export const Loading: Story = { args: { inUse: undefined, own: undefined } };

export const LoadFailed: Story = {
	args: { inUse: undefined, hasLoadError: true },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("switch")).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await expect(args.onRetryLoad).toHaveBeenCalledOnce();
	},
};
