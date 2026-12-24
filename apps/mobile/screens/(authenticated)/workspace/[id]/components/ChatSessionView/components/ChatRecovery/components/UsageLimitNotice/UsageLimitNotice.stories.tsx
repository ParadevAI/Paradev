import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { UsageLimitNotice } from "./UsageLimitNotice";

const limit = {
	hitAtMs: Date.now(),
	resetsAtMs: Date.now() + 3_600_000,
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
		providerLabel: "Codex",
		busy: false,
		disabled: false,
		onRefresh: action("refresh"),
		onRespond: action("respond"),
		onSwitch: action("switch"),
	},
} satisfies Meta<typeof UsageLimitNotice>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SwitchAccount: Story = {
	args: {
		accounts: {
			current: "work@example.com",
			defaultName: "work@example.com",
			defaultKey: "work",
			currentIsDefault: true,
			choices: [
				{
					key: "personal",
					name: "Personal",
					managed: true,
					api: false,
					percent: 23,
				},
				{
					key: "local",
					name: "Studio",
					managed: false,
					api: false,
					percent: 61,
				},
			],
		},
	},
};
export const AtLimit: Story = {};
export const Scheduled: Story = {
	args: { limit: { ...limit, resumeAtReset: true } },
};
export const UnknownReset: Story = { args: { limit: { hitAtMs: 1 } } };
export const SwitchOrRetry: Story = {
	args: { ...SwitchAccount.args, limit: { hitAtMs: 1 } },
};
