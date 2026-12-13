import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { expectInsideBox } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { RemoveAccountDialog } from "./RemoveAccountDialog";

const LOCAL_PROFILE: UsageAccount = {
	agent: "claude",
	accountKey: "work",
	credentialKind: "subscription",
	sourceLabel: "~/.claude-work",
	email: "maya@northwind.dev",
	plan: "max",
	status: "ok",
	statusDetail: null,
	windows: [],
	creditsBalance: null,
	extraUsage: null,
	selection: "~/.claude-work",
	isDefault: false,
	fetchedAt: new Date("2026-12-04T19:55:00.000Z"),
};

const meta = {
	component: RemoveAccountDialog,
	args: {
		account: LOCAL_PROFILE,
		onOpenChange: fn(),
		onConfirm: fn(),
		isRemoving: false,
	},
} satisfies Meta<typeof RemoveAccountDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const openDialog = async () => {
	const dialog = await within(document.body).findByRole("alertdialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return dialog;
};

export const LocalProfile: Story = {
	play: async ({ args }) => {
		const dialog = await openDialog();
		await expect(dialog).toHaveTextContent(
			"Running agents on this profile lose access.",
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Remove" }),
		);
		await expect(args.onConfirm).toHaveBeenCalled();
	},
};

export const CodexProfile: Story = {
	args: {
		account: {
			...LOCAL_PROFILE,
			agent: "codex",
			sourceLabel: "~/.codex-personal",
			email: "jonas@northwind.dev",
		},
	},
	play: async () => {
		const dialog = await openDialog();
		await expect(dialog).toHaveTextContent("local Codex session history");
	},
};

export const SavedInParadev: Story = {
	args: {
		account: {
			...LOCAL_PROFILE,
			accountKey: "router:acct_claude_work",
			selection: null,
		},
	},
	play: async () => {
		const dialog = await openDialog();
		await expect(dialog).toHaveTextContent("cloud workspaces stop using it");
		await expect(dialog).not.toHaveTextContent("lose access");
	},
};

export const Removing: Story = {
	args: { isRemoving: true },
	play: async () => {
		const dialog = await openDialog();
		await expect(
			within(dialog).getByRole("button", { name: "Remove" }),
		).toBeDisabled();
	},
};

export const LongEmailAndPath: Story = {
	args: {
		account: {
			...LOCAL_PROFILE,
			email:
				"alexandria.konstantinopoulou-vanderberg@engineering.northwind-holdings.example.com",
			sourceLabel:
				"/Users/alexandria/Library/Application Support/Paradev/agent-profiles/claude-engineering-shared",
		},
	},
	play: async () => {
		const dialog = await openDialog();
		expectInsideBox(dialog);
	},
};
