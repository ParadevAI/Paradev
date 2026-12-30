import type { Meta, StoryObj } from "@storybook/react-native";
import { PluginIcon } from "./PluginIcon";

const meta = {
	title: "workspace/PluginIcon",
	component: PluginIcon,
	args: { pluginName: "linear", size: 32 },
} satisfies Meta<typeof PluginIcon>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Vector artwork. */
export const Svg: Story = {};

/** Bitmap artwork. */
export const Bitmap: Story = { args: { pluginName: "grafana" } };

/** The size a tool row uses. */
export const RowSize: Story = { args: { size: 12 } };
