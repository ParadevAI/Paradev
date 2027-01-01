import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { TurnFailureKind } from "@superset/chat/protocol";
import { CircleAlert, KeyRound, X } from "lucide-react-native";
import {
	ActivityIndicator,
	ScrollView,
	useWindowDimensions,
	View,
} from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

import type { CloudSignIn } from "./types";
import { signInInstructions } from "./utils/signInInstructions";

const titles = {
	crashed: msg({ message: "The agent crashed" }),
	timeout: msg({ message: "The agent stopped responding" }),
	auth: msg({ message: "The agent is signed out" }),
	network: msg({ message: "Couldn't reach the model provider" }),
	model_unavailable: msg({ message: "This model isn't available" }),
	context_too_long: msg({
		message: "This conversation is too long for the model",
	}),
	refused: msg({ message: "The model declined to continue" }),
	usage_limit: msg({ message: "Usage limit reached" }),
	session_lost: msg({ message: "The agent lost this conversation" }),
	host_stopped: msg({ message: "Paused when Paradev closed" }),
	unknown: msg({ message: "Task interrupted" }),
} satisfies Record<TurnFailureKind, ReturnType<typeof msg>>;

type Action = "continue" | "changeModel" | "signIn" | "newChat";

const actions: Record<TurnFailureKind, Action[]> = {
	crashed: ["continue", "newChat"],
	timeout: ["continue", "changeModel"],
	auth: ["signIn", "continue"],
	network: ["continue", "changeModel"],
	model_unavailable: ["changeModel", "continue"],
	context_too_long: ["newChat", "continue"],
	refused: ["continue", "changeModel"],
	usage_limit: ["changeModel", "continue"],
	session_lost: ["continue", "newChat"],
	host_stopped: ["continue"],
	unknown: ["continue", "changeModel"],
};

export function TurnFailureNotice({
	kind,
	label,
	cloudSignIn,
	busy,
	onDismiss,
	onContinue,
	onChangeModel,
	onSignIn,
	onNewChat,
}: {
	kind: TurnFailureKind;
	label?: string;
	/** Set for a signed-out agent in a cloud workspace. */
	cloudSignIn?: CloudSignIn;
	busy?: boolean;
	onDismiss: () => void;
	onContinue?: () => void;
	onChangeModel?: () => void;
	onSignIn?: () => void;
	onNewChat?: () => void;
}) {
	const { i18n, t } = useLingui();
	const { height } = useWindowDimensions();
	const auth = kind === "auth";
	const viewerCloudSignIn =
		cloudSignIn?.by === "viewer" ? cloudSignIn.state : undefined;
	const viewerMustSignIn = !cloudSignIn || viewerCloudSignIn === "needed";
	const offered: Action[] =
		auth && !viewerMustSignIn ? ["continue", "signIn"] : actions[kind];
	const buttons = {
		continue: { label: t({ message: "Continue" }), onPress: onContinue },
		signIn: {
			label: label
				? t({ message: "Sign in" })
				: t({ message: "Open Terminal" }),
			onPress: !cloudSignIn || viewerCloudSignIn ? onSignIn : undefined,
		},
		changeModel: {
			label: t({ message: "Change model" }),
			onPress: onChangeModel,
		},
		newChat: { label: t({ message: "New chat" }), onPress: onNewChat },
	};
	return (
		<ScrollView
			className="mx-1"
			style={{ maxHeight: height * 0.5 }}
			keyboardShouldPersistTaps="handled"
		>
			<Alert icon={auth ? KeyRound : CircleAlert} className="pb-3">
				<View
					className="flex-row items-center gap-2"
					accessibilityLiveRegion="polite"
				>
					<AlertTitle className="flex-1 text-[15px] font-semibold">
						{auth && label && viewerMustSignIn
							? t({ message: `Sign in to ${label}` })
							: i18n._(titles[kind])}
					</AlertTitle>
					{busy ? (
						<ActivityIndicator size="small" />
					) : (
						<Button
							variant="ghost"
							size="icon"
							className="-mr-2 -mt-2"
							accessibilityLabel={t({ message: "Dismiss" })}
							onPress={onDismiss}
						>
							<Icon as={X} className="size-4 text-muted-foreground" />
						</Button>
					)}
				</View>
				{auth &&
					signInInstructions(cloudSignIn, !!onContinue).map((line) => (
						<AlertDescription key={line.id}>{i18n._(line)}</AlertDescription>
					))}
				<View className="flex-row flex-wrap gap-2">
					{offered
						.map((action) => buttons[action])
						.filter((button) => button.onPress)
						.map((button, index) => (
							<Button
								key={button.label}
								variant={index === 0 ? "default" : "secondary"}
								disabled={busy}
								className="h-auto min-h-11 max-w-full"
								onPress={button.onPress}
							>
								<Text className="shrink text-center">{button.label}</Text>
							</Button>
						))}
				</View>
			</Alert>
		</ScrollView>
	);
}
