import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { UsageLimit, UsageLimitAction } from "@superset/chat/protocol";
import { formatDateTime } from "@superset/i18n/format";
import { Clock3, Gauge, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
	ActivityIndicator,
	AppState,
	ScrollView,
	useWindowDimensions,
	View,
} from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

const limitTitles: Record<string, ReturnType<typeof msg>> = {
	five_hour: msg({ message: "5-hour limit reached" }),
	seven_day: msg({ message: "Weekly limit reached" }),
	seven_day_opus: msg({ message: "Weekly Opus limit reached" }),
	seven_day_sonnet: msg({ message: "Weekly Sonnet limit reached" }),
	seven_day_overage_included: msg({ message: "Extra usage limit reached" }),
	overage: msg({ message: "Extra usage limit reached" }),
};

interface Props {
	limit: UsageLimit;
	defaultName?: string | null;
	accountsError?: string;
	onRefresh: () => void;
	onSwitch?: () => void;
	onRespond: (action: UsageLimitAction) => void;
	busy: boolean;
	disabled: boolean;
}

export function UsageLimitNotice({
	limit,
	defaultName,
	accountsError,
	onRefresh,
	onSwitch,
	onRespond,
	busy,
	disabled,
}: Props) {
	const { i18n, t } = useLingui();
	const { height, fontScale } = useWindowDimensions();
	const { resetsAtMs, resumeAtReset, window } = limit;
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		if (!resetsAtMs || resetsAtMs <= now) return;
		const update = () => setNow(Date.now());
		const timer = setTimeout(update, Math.min(resetsAtMs - now, 2_147_483_647));
		const listener = AppState.addEventListener("change", update);
		return () => {
			clearTimeout(timer);
			listener.remove();
		};
	}, [now, resetsAtMs]);
	const waiting = resetsAtMs !== undefined && resetsAtMs > now;
	const windowTitle =
		window && Object.hasOwn(limitTitles, window)
			? limitTitles[window]
			: undefined;
	const title = resumeAtReset
		? t({ message: "Resuming at reset" })
		: windowTitle
			? i18n._(windowTitle)
			: t({ message: "Usage limit reached" });
	const until =
		resetsAtMs === undefined
			? null
			: formatDateTime(
					resumeAtReset ? (limit.resumesAtMs ?? resetsAtMs) : resetsAtMs,
					{
						month: "short",
						day: "numeric",
						hour: "numeric",
						minute: "2-digit",
					},
				);
	const timing = resumeAtReset
		? until
		: waiting
			? t({ message: `Resets at ${until}` })
			: until
				? t({ message: "Limit has reset" })
				: null;
	const locked = busy || disabled;
	return (
		<ScrollView
			style={{ maxHeight: height * 0.5 }}
			className="mx-1"
			keyboardShouldPersistTaps="handled"
		>
			<Alert
				className="pb-3"
				icon={resumeAtReset ? Clock3 : Gauge}
				iconClassName="text-amber-600 dark:text-amber-400"
			>
				<View className="flex-row items-start gap-2">
					<View className="min-w-0 flex-1" accessibilityLiveRegion="polite">
						<AlertTitle className="text-[15px] font-semibold">
							{title}
						</AlertTitle>
						{defaultName ? (
							<AlertDescription
								numberOfLines={fontScale > 1.5 ? 3 : 1}
								ellipsizeMode="middle"
							>
								{t({ message: "Default" })} · {defaultName}
							</AlertDescription>
						) : null}
						{timing || limit.model ? (
							<AlertDescription>
								{[limit.model, timing].filter(Boolean).join(" · ")}
							</AlertDescription>
						) : null}
					</View>
					{busy ? <ActivityIndicator size="small" /> : null}
					{!resumeAtReset ? (
						<Button
							variant="ghost"
							size="icon"
							className="-mr-2 -mt-2"
							accessibilityLabel={t({
								message: "Dismiss the usage limit notice",
							})}
							disabled={locked}
							onPress={() => onRespond("dismiss")}
						>
							<Icon as={X} className="size-4 text-muted-foreground" />
						</Button>
					) : null}
				</View>
				{accountsError ? (
					<Button
						variant="link"
						className="h-auto max-w-full self-start pl-6"
						disabled={locked}
						onPress={onRefresh}
					>
						<Text className="shrink underline">{accountsError}</Text>
					</Button>
				) : null}
				<View className="mt-1 flex-row flex-wrap gap-2">
					{onSwitch ? (
						<Button
							disabled={locked}
							className="h-auto min-h-11 max-w-full"
							onPress={onSwitch}
						>
							<Text className="shrink text-center">
								{t({ message: "Switch account" })}
							</Text>
						</Button>
					) : null}
					<Button
						variant={onSwitch ? "secondary" : "default"}
						className="h-auto min-h-11 max-w-full"
						disabled={locked}
						onPress={() =>
							onRespond(
								resumeAtReset
									? "cancel_resume_at_reset"
									: waiting
										? "resume_at_reset"
										: "resume",
							)
						}
					>
						<Text className="shrink text-center">
							{resumeAtReset
								? t({ message: "Cancel the automatic resume" })
								: waiting
									? t({ message: "Resume at reset" })
									: t({ message: "Try again" })}
						</Text>
					</Button>
				</View>
			</Alert>
		</ScrollView>
	);
}
