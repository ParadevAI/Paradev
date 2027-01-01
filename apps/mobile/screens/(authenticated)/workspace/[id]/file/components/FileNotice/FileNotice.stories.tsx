import type { Meta, StoryObj } from "@storybook/react-native";
import { FileNotice } from "./FileNotice";

const meta = {
	title: "workspace/FileNotice",
	component: FileNotice,
	parameters: { fullBleed: true },
	args: { children: "This file is empty or was deleted." },
} satisfies Meta<typeof FileNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Short: Story = {};

export const LongPath: Story = {
	args: {
		children:
			"Path not found: packages/ledger-service/src/internal/bank-providers/reconciliation-worker/reconcile-outstanding-settlements-for-closed-merchant-accounts.ts",
	},
};
