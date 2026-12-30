import type { Meta, StoryObj } from "@storybook/react-native";
import { useState } from "react";
import { View } from "react-native";
import { action } from "storybook/actions";
import { UsageLimitNotice } from "./UsageLimitNotice";

const limit = {
	hitAtMs: Date.UTC(2030, 0, 15, 14),
	resetsAtMs: Date.UTC(2030, 0, 15, 15),
	window: "five_hour",
	model: "Codex",
};
const meta = {
	title: "workspace/UsageLimitNotice",
	component: UsageLimitNotice,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-3">
				<Story />
			</View>
		),
	],
	args: {
		limit,
		busy: false,
		disabled: false,
		onRefresh: action("refresh"),
		onRespond: action("respond"),
	},
} satisfies Meta<typeof UsageLimitNotice>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SwitchAccount: Story = {
	args: { defaultName: "work@example.com", onSwitch: action("switch") },
};
export const AtLimit: Story = {};
export const AccountsUnavailable: Story = {
	args: { accountsError: "Could not load your agent accounts." },
	render: function RetryAccounts(args) {
		const [retried, setRetried] = useState(false);
		return (
			<UsageLimitNotice
				{...args}
				{...(retried && SwitchAccount.args)}
				accountsError={retried ? undefined : args.accountsError}
				onRefresh={() => {
					args.onRefresh();
					setRetried(true);
				}}
			/>
		);
	},
};
export const HostNeedsUpdate: Story = {
	args: { accountsError: "This host needs an update" },
};
export const SwitchingAccount: Story = {
	args: { ...SwitchAccount.args, busy: true },
};
export const Disconnected: Story = {
	args: { ...SwitchAccount.args, disabled: true },
};
export const LimitReset: Story = {
	args: {
		limit: {
			...limit,
			hitAtMs: Date.UTC(2025, 0, 15, 14),
			resetsAtMs: Date.UTC(2025, 0, 15, 15),
		},
	},
};
export const Scheduled: Story = {
	args: { limit: { ...limit, resumeAtReset: true } },
};
export const UnknownReset: Story = { args: { limit: { hitAtMs: 1 } } };
export const SwitchOrRetry: Story = {
	args: { ...SwitchAccount.args, limit: { hitAtMs: 1 } },
};
