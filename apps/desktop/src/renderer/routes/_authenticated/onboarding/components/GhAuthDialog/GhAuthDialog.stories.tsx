import type { Meta, StoryObj } from "@storybook/react-vite";
import { useThemeStore } from "renderer/stores/theme";
import { toXtermTheme } from "renderer/stores/theme/utils";
import { getBuiltInTheme, getTerminalColors } from "shared/themes";
import { expect, fn, waitFor, within } from "storybook/test";
import { GhAuthDialog } from "./GhAuthDialog";

function terminalThemeFor(themeId: "light" | "dark") {
	const theme = getBuiltInTheme(themeId);
	if (!theme) throw new Error(`Missing built-in theme ${themeId}`);
	return toXtermTheme(getTerminalColors(theme));
}

const meta = {
	component: GhAuthDialog,
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story, context) => {
			useThemeStore.setState({
				terminalTheme: terminalThemeFor(
					context.globals.theme === "light" ? "light" : "dark",
				),
			});
			return (
				<div className="h-[520px] bg-background">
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

export const SignIn: Story = {};

export const Install: Story = {
	args: { mode: "install" },
};

export const LightTerminal: Story = {
	globals: { theme: "light" },
	play: async () => {
		const dialog = await within(document.body).findByRole("dialog");
		const box = dialog.querySelector<HTMLElement>(".xterm")?.closest(".border");
		const probe = document.createElement("div");
		probe.style.backgroundColor = terminalThemeFor("light").background ?? "";
		document.body.append(probe);
		const expected = getComputedStyle(probe).backgroundColor;
		probe.remove();
		await waitFor(() => {
			expect(box).toBeTruthy();
			expect(getComputedStyle(box as HTMLElement).backgroundColor).toBe(
				expected,
			);
		});
	},
};
