import type { Meta, StoryObj } from "@storybook/react-vite";
import { CheckIcon } from "lucide-react";
import { ThemePreviewCard } from "./theme-preview-card";

const DARK = {
	name: "Midnight",
	subtitle: "Dark",
	backgroundColor: "#0d1117",
	foregroundColor: "#e6edf3",
	promptColor: "#7ee787",
	infoColor: "#79c0ff",
	readyColor: "#56d364",
	palette: [
		"#484f58",
		"#ff7b72",
		"#3fb950",
		"#d29922",
		"#58a6ff",
		"#bc8cff",
		"#39c5cf",
		"#b1bac4",
	],
};

const LIGHT = {
	name: "Paper",
	subtitle: "Light",
	backgroundColor: "#ffffff",
	foregroundColor: "#1f2328",
	promptColor: "#1a7f37",
	infoColor: "#0969da",
	readyColor: "#116329",
	palette: [
		"#24292f",
		"#cf222e",
		"#116329",
		"#4d2d00",
		"#0969da",
		"#8250df",
		"#1b7c83",
		"#6e7781",
	],
};

const meta = {
	title: "UI/ThemePreviewCard",
	component: ThemePreviewCard,
	args: DARK,
	decorators: [
		(Story) => (
			<div className="w-80 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ThemePreviewCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Dark: Story = {};

export const Light: Story = { args: LIGHT };

export const NoSubtitle: Story = { args: { subtitle: undefined } };

export const Selected: Story = {
	args: {
		className: "ring-2 ring-primary",
		footerRight: <CheckIcon className="size-4" aria-label="Selected" />,
	},
};

export const CustomTerminalText: Story = {
	args: {
		commandText: "bun run test:stories",
		infoText: "Rendering 312 stories in Chromium...",
		readyText: "312 passed in 9.8 s",
	},
};

export const LongName: Story = {
	args: {
		name: "Solarized Dark High Contrast for late night reviews",
		subtitle: "Custom theme imported from ~/.config/themes/solarized-hc.json",
		footerRight: <span className="text-xs text-muted-foreground">Custom</span>,
	},
};

export const RepeatedPaletteColors: Story = {
	args: {
		name: "Mono",
		palette: ["#484f58", "#484f58", "#b1bac4", "#b1bac4", "#e6edf3"],
		paletteItemClassName: "h-3 w-8",
	},
};
