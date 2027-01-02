import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { RenderErrorFallback } from "./RenderErrorFallback";

const meta = {
	title: "shared/RenderErrorFallback",
	component: RenderErrorFallback,
	parameters: { fullBleed: true },
	args: {
		onRetry: action("retry"),
		onGoHome: action("go home"),
	},
} satisfies Meta<typeof RenderErrorFallback>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Screen: Story = {};

/** Home itself failed, or the whole app did: there is nowhere to go back to. */
export const NoHome: Story = { args: { onGoHome: undefined } };
