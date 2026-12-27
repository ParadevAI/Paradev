import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { TurnFailureNotice } from "./TurnFailureNotice";

const meta = {
	title: "workspace/TurnFailureNotice",
	component: TurnFailureNotice,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-3">
				<Story />
			</View>
		),
	],
	args: {
		kind: "auth",
		onDismiss: action("dismiss"),
		onContinue: action("continue"),
		onSignIn: action("sign in"),
		onChangeModel: action("change model"),
		onNewChat: action("new chat"),
	},
} satisfies Meta<typeof TurnFailureNotice>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Codex: Story = { args: { label: "Codex" } };
export const Cloud: Story = { args: { label: "Claude Code", cloud: true } };
export const Terminal: Story = {};
export const Restarting: Story = { args: { label: "Codex", busy: true } };
export const BackgroundTask: Story = {
	args: { label: "Claude Code", onContinue: undefined },
};
export const Crashed: Story = { args: { kind: "crashed" } };
export const Timeout: Story = { args: { kind: "timeout" } };
export const Network: Story = { args: { kind: "network" } };
export const ModelUnavailable: Story = { args: { kind: "model_unavailable" } };
export const NoOtherModel: Story = {
	args: { kind: "model_unavailable", onChangeModel: undefined },
};
export const ContextTooLong: Story = { args: { kind: "context_too_long" } };
export const Refused: Story = { args: { kind: "refused" } };
export const UsageLimitWithoutReset: Story = { args: { kind: "usage_limit" } };
export const SessionLost: Story = { args: { kind: "session_lost" } };
export const HostStopped: Story = { args: { kind: "host_stopped" } };
export const Unknown: Story = { args: { kind: "unknown" } };
