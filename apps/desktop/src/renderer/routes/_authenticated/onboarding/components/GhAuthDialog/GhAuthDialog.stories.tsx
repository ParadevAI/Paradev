import type { Meta, StoryObj } from "@storybook/react-vite";
import { useThemeStore } from "renderer/stores/theme";
import { toXtermTheme } from "renderer/stores/theme/utils";
import { getBuiltInTheme, getTerminalColors } from "shared/themes";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { GhAuthDialog } from "./GhAuthDialog";

function terminalThemeFor(themeId: "light" | "dark") {
	const theme = getBuiltInTheme(themeId);
	if (!theme) throw new Error(`Missing built-in theme ${themeId}`);
	return toXtermTheme(getTerminalColors(theme));
}

const meta = {
	component: GhAuthDialog,
	decorators: [
		(Story, context) => {
			useThemeStore.setState({
				terminalTheme: terminalThemeFor(
					context.globals.theme === "light" ? "light" : "dark",
				),
			});
			return (
				<div className="h-[520px]">
					<Story />
				</div>
			);
		},
	],
	args: {
		open: true,
		mode: "auth",
		onOpenChange: fn(),
		onExit: fn(),
	},
} satisfies Meta<typeof GhAuthDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const dialogOf = async () => {
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return within(dialog);
};

export const SignIn: Story = {
	play: async ({ args }) => {
		const dialog = await dialogOf();
		await expect(
			dialog.getByRole("heading", { name: "Sign in to GitHub CLI" }),
		).toBeVisible();
		await expect(dialog.getByText("Follow the prompts below")).toBeVisible();
		await userEvent.keyboard("{Escape}");
		await expect(args.onOpenChange).toHaveBeenCalledWith(false);
	},
};

export const Install: Story = {
	args: { mode: "install" },
	play: async () => {
		const dialog = await dialogOf();
		await expect(
			dialog.getByRole("heading", { name: "Install GitHub CLI" }),
		).toBeVisible();
		await expect(dialog.getByText("Follow the prompts below")).toBeVisible();
	},
};

export const LightTerminal: Story = {
	globals: { theme: "light" },
	play: async () => {
		const dialog = await within(document.body).findByRole("dialog");
		const probe = document.createElement("div");
		probe.style.backgroundColor = terminalThemeFor("light").background ?? "";
		document.body.append(probe);
		const expected = getComputedStyle(probe).backgroundColor;
		probe.remove();
		await waitFor(() => {
			const box = dialog
				.querySelector<HTMLElement>(".xterm")
				?.closest(".border");
			expect(box).toBeTruthy();
			expect(getComputedStyle(box as HTMLElement).backgroundColor).toBe(
				expected,
			);
		});
	},
};
