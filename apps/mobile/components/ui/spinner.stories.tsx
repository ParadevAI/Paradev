import type { Meta, StoryObj } from "@storybook/react-native";
import { Spinner } from "@/components/ui/spinner";
import { LOADING_COLOR } from "@/lib/theme";

const meta = {
	title: "ui/Spinner",
	component: Spinner,
	args: { size: "small" },
	argTypes: {
		size: { control: "select", options: ["small", "large"] },
	},
} satisfies Meta<typeof Spinner>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Large: Story = { args: { size: "large" } };

export const CustomColor: Story = { args: { color: LOADING_COLOR } };
