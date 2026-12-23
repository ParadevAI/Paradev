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
	state: GroupDevPlugin["state"] = "ready",
): GroupDevPlugin => ({ devId: DEV_ID, app, userId, userName, state });

const account = (label: string) => ({ id: label, label });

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
		inUse: [lent("linear", PRIYA, "Priya"), lent("notion", ME, "Sam")],
		own: [
			{ name: "github", displayName: "GitHub", accounts: [account("sam")] },
			{
				name: "linear",
				displayName: "Linear",
				accounts: [account("sam@a.test")],
			},
			{
				name: "notion",
				displayName: "Notion",
				accounts: [account("sam@a.test")],
			},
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
					setInUse([...(inUse ?? []), lent(app, ME, "Sam")]);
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
		await expect(toggle(canvasElement, /GitHub/)).toHaveFocus();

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
			/act as you in Paradev: on your computers, in your projects and on your bill.*A trigger's event can start Launch too, and it then also acts as you.*People added to this group later can use it too/,
		);
	},
};

/** Turning a plugin on shares every account of it, so the row counts them and the dialog lists them. */
export const TwoAccounts: Story = {
	args: {
		own: [
			{
				name: "gmail",
				displayName: "Gmail",
				accounts: [account("sam@a.test"), account("sam@home.test")],
			},
		],
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(toggle(canvasElement, /Gmail.*2 accounts/));
		const asked = await dialog();
		await expect(asked).toHaveTextContent(
			"People added to this group later can use it too",
		);
		await expect(
			within(asked)
				.getAllByRole("listitem")
				.map((item) => item.textContent),
		).toEqual(["sam@a.test", "sam@home.test"]);
	},
};

/** A sign-in that expired is still shared: it stays on, says so, and can be turned off. */
export const SignInExpired: Story = {
	args: {
		inUse: [
			lent("gmail", ME, "Sam", "expired"),
			lent("linear", PRIYA, "Priya", "expired"),
		],
	},
	play: async ({ canvasElement, args }) => {
		await expect(
			toggle(canvasElement, /Linear.*Priya's, they need to connect it again/),
		).toBeChecked();
		const mine = toggle(canvasElement, /Gmail.*Yours, connect it again/);
		await expect(mine).toBeChecked();
		await userEvent.click(mine);
		await expect(args.onTurnOff).toHaveBeenCalledWith("gmail");
	},
};

/** The switch shows the choice at once, and nothing else changes until it is saved. */
export const Saving: Story = {
	args: { onTurnOn: fn(() => new Promise(() => {})) },
	play: async ({ canvasElement }) => {
		await userEvent.click(toggle(canvasElement, /GitHub/));
		await userEvent.click(
			within(await dialog()).getByRole("button", { name: "Turn on" }),
		);
		await noDialog();
		await expect(toggle(canvasElement, /GitHub/)).toBeChecked();
		await expect(toggle(canvasElement, /Notion/)).toBeDisabled();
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
