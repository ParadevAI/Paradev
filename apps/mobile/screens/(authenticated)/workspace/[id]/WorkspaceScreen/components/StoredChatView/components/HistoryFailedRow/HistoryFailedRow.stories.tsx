import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { HistoryFailedRow } from "./HistoryFailedRow";

const meta = {
	title: "workspace/HistoryFailedRow",
	component: HistoryFailedRow,
	parameters: { fullBleed: true },
	args: { retrying: false, onRetry: action("retry") },
} satisfies Meta<typeof HistoryFailedRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Failed: Story = {};

export const Retrying: Story = { args: { retrying: true } };
