import type { Meta, StoryObj } from "@storybook/react-native";
import { Composer, type ComposerHandle } from "@superset/composer";
import { useEffect, useRef, useState } from "react";
import {
	KeyboardAvoidingView,
	ScrollView,
	View,
	type ViewInstance,
} from "react-native";
import { action } from "storybook/actions";
import { UserMessageBubble } from "../../../../../ChatRowView/components/UserMessageBubble";
import { SystemLine } from "../../../../../SystemLine";
import { TurnFailureNotice } from "./TurnFailureNotice";

const meta = {
	title: "workspace/TurnFailureNotice",
	component: TurnFailureNotice,
	parameters: { fullBleed: true },
	decorators: [
		(Story, context) =>
			context.parameters.ownsScroll ? (
				<Story />
			) : (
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
export const CodexInConversation: Story = {
	args: Codex.args,
	parameters: { ownsScroll: true },
	render: function Conversation(args) {
		const preview = useRef<ViewInstance>(null);
		const composer = useRef<ComposerHandle>(null);
		const [composerHeight, setComposerHeight] = useState(0);
		const [previewTop, setPreviewTop] = useState<number>();
		const [dismissed, setDismissed] = useState(false);
		const ready = composerHeight > 0 && previewTop !== undefined;
		useEffect(() => {
			if (ready) composer.current?.focus();
		}, [ready]);
		return (
			<View
				ref={preview}
				className="flex-1"
				onLayout={() =>
					preview.current?.measureInWindow((_, y) => setPreviewTop(y))
				}
			>
				<KeyboardAvoidingView
					className="flex-1"
					behavior="padding"
					keyboardVerticalOffset={previewTop}
				>
					<View
						className="flex-1 gap-2 px-3 pb-2"
						style={{ marginBottom: dismissed ? 0 : composerHeight }}
					>
						<ScrollView
							contentContainerClassName="gap-3 px-1 py-4"
							keyboardDismissMode="on-drag"
						>
							<UserMessageBubble
								harness="codex"
								content={[
									{
										type: "text",
										text: "Check whether this branch is up to date with main.",
									},
								]}
							/>
							<SystemLine tone="error">{"Authentication required"}</SystemLine>
						</ScrollView>
						{!dismissed && (
							<View className="shrink">
								<TurnFailureNotice
									{...args}
									onDismiss={() => {
										args.onDismiss();
										setDismissed(true);
									}}
								/>
							</View>
						)}
					</View>
				</KeyboardAvoidingView>
				{!dismissed && (
					<View className="absolute inset-0" pointerEvents="box-none">
						<Composer
							ref={composer}
							placeholder="Type a message..."
							compactEditor
							backdrop="passthrough"
							onHeightChange={setComposerHeight}
							onSubmit={action("send")}
							onAttachmentsPress={action("attachments")}
						/>
					</View>
				)}
			</View>
		);
	},
};
export const CloudOwner: Story = {
	args: {
		label: "Claude Code",
		cloudSignIn: { by: "viewer", state: "needed" },
	},
};
export const CloudOwnerWithPendingWork: Story = {
	args: {
		label: "Codex",
		cloudSignIn: { by: "viewer", state: "needed" },
		onContinue: undefined,
	},
};
export const CloudOwnerSignedInAgain: Story = {
	args: { label: "Codex", cloudSignIn: { by: "viewer", state: "renewed" } },
};
export const CloudOwnerManual: Story = {
	args: {
		label: "Claude Code",
		cloudSignIn: { by: "viewer", state: "manual" },
	},
};
export const CloudOwnerUnchecked: Story = {
	args: {
		label: "Claude Code",
		cloudSignIn: { by: "viewer", state: "unchecked" },
	},
};
export const CloudGuest: Story = {
	args: {
		label: "Claude Code",
		cloudSignIn: { by: "creator", name: "Maya Fernández" },
	},
};
export const CloudChecking: Story = {
	args: { label: "Codex", cloudSignIn: { by: "unknown" } },
};
export const Terminal: Story = {};
export const Restarting: Story = { args: { label: "Codex", busy: true } };
export const BackgroundTask: Story = {
	args: { label: "Claude Code", onContinue: undefined },
};
export const Crashed: Story = { args: { kind: "crashed" } };
export const CrashedWithoutNewChat: Story = {
	args: { kind: "crashed", onNewChat: undefined },
};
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
export const SessionLostWithoutNewChat: Story = {
	args: { kind: "session_lost", onNewChat: undefined },
};
export const HostStopped: Story = { args: { kind: "host_stopped" } };
export const Unknown: Story = { args: { kind: "unknown" } };
