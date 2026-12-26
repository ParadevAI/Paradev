import type { Meta, StoryObj } from "@storybook/react-native";
import { CloudStateGlyph } from "./CloudStateGlyph";

const meta = {
	title: "home/CloudStateGlyph",
	component: CloudStateGlyph,
	args: { state: "awake" },
} satisfies Meta<typeof CloudStateGlyph>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Awake: Story = {};

export const Asleep: Story = { args: { state: "asleep" } };

export const Waking: Story = { args: { state: "waking" } };
