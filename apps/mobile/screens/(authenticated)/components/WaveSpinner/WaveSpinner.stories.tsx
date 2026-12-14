import type { Meta, StoryObj } from "@storybook/react-native";
import { LOADING_COLOR, THEME } from "@/lib/theme";
import { WaveSpinner } from "./WaveSpinner";

const meta = {
	title: "shared/WaveSpinner",
	component: WaveSpinner,
	args: { color: LOADING_COLOR },
} satisfies Meta<typeof WaveSpinner>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Loading: Story = {};

export const Muted: Story = { args: { color: THEME.dark.mutedForeground } };
