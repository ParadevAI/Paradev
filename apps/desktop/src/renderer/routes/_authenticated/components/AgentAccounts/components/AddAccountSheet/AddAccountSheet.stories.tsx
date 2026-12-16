import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import { AddAccountSheet } from "./AddAccountSheet";

const meta = {
	component: AddAccountSheet,
	args: {
		open: true,
		onOpenChange: fn(),
		agents: ["claude", "codex", "agy"],
		onContinue: fn(),
	},
} satisfies Meta<typeof AddAccountSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Providers: Story = {};

/** Managed is the default storage. */
export const CodexManagedApiKey: Story = {
	play: async ({ args }) => {
		await userEvent.click(await screen.findByRole("button", { name: "Codex" }));
		await userEvent.click(screen.getByRole("radio", { name: /API key/ }));
		await expect(screen.getByRole("radio", { name: /Managed/ })).toBeChecked();
		await userEvent.click(screen.getByRole("button", { name: "Continue" }));
		await expect(args.onContinue).toHaveBeenCalledWith("codex", {
			credentialKind: "api_key",
			storage: "managed",
		});
	},
};

/** Antigravity takes a subscription or an API key, both kept by Paradev. */
export const AntigravitySubscription: Story = {
	play: async ({ args }) => {
		await userEvent.click(
			await screen.findByRole("button", { name: "Antigravity" }),
		);
		await expect(
			screen.getByRole("radio", { name: /Subscription/ }),
		).toBeChecked();
		await expect(screen.getByRole("radio", { name: /API key/ })).toBeEnabled();
		await expect(screen.getByRole("radio", { name: /Local/ })).toBeDisabled();
		await expect(screen.getByRole("radio", { name: /Managed/ })).toBeChecked();
		await userEvent.click(screen.getByRole("button", { name: "Continue" }));
		await expect(args.onContinue).toHaveBeenCalledWith("agy", {
			credentialKind: "subscription",
			storage: "managed",
		});
	},
};

/** A Claude subscription needs no further form, so its name is asked here. */
export const ClaudeSubscriptionName: Story = {
	play: async ({ args }) => {
		await userEvent.click(
			await screen.findByRole("button", { name: "Claude Code" }),
		);
		const name = screen.getByRole("textbox", { name: "Name" });
		await userEvent.clear(name);
		await userEvent.type(name, "personal");
		await userEvent.click(screen.getByRole("button", { name: "Continue" }));
		await expect(args.onContinue).toHaveBeenCalledWith("claude", {
			credentialKind: "subscription",
			storage: "managed",
			name: "personal",
		});
	},
};
