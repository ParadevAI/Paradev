import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { UsageLimit, UsageLimitAction } from "@superset/chat/protocol";
import { formatDateTime } from "@superset/i18n/format";
import { Clock3, Gauge, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
	ActivityIndicator,
	AppState,
	Pressable,
	ScrollView,
	useWindowDimensions,
	View,
} from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { AccountPicker, type ChatAccounts } from "./components/AccountPicker";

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
	providerLabel?: string;
	accounts?: ChatAccounts | null;
	accountsError?: string;
	onRefresh: () => void;
	onSwitch: (key: string) => void;
	onRespond: (action: UsageLimitAction) => void;
	busy: boolean;
	disabled: boolean;
}

export function UsageLimitNotice({
	limit,
	providerLabel,
	accounts,
	accountsError,
	onRefresh,
	onSwitch,
	onRespond,
	busy,
	disabled,
}: Props) {
	const { i18n, t } = useLingui();
	const { height } = useWindowDimensions();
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
	const choices = accounts?.choices ?? [];
	const locked = busy || disabled;
	const canSwitch = choices.length > 0;
	const [picking, setPicking] = useState(false);
	return (
		<View className="bg-secondary border-border mx-1 self-stretch rounded-2xl border px-3.5 pt-3 pb-2">
			{picking && accounts && providerLabel && canSwitch ? (
				<AccountPicker
					accounts={accounts}
					providerLabel={providerLabel}
					disabled={locked}
					onClose={() => setPicking(false)}
					onSwitch={onSwitch}
				/>
			) : null}
			<ScrollView
				style={{ maxHeight: height * 0.5 }}
				keyboardShouldPersistTaps="handled"
			>
				<View className="flex-row items-start gap-2.5">
					<Icon
						as={resumeAtReset ? Clock3 : Gauge}
						className="mt-0.5 size-5 text-amber-600 dark:text-amber-400"
					/>
					<View
						className="min-w-0 flex-1 gap-0.5"
						accessibilityLiveRegion="polite"
					>
						<Text className="text-[15px] font-semibold">{title}</Text>
						{accounts?.defaultName ? (
							<Text
								numberOfLines={1}
								ellipsizeMode="middle"
								className="text-muted-foreground text-sm"
							>
								{t({ message: "Default" })} · {accounts.defaultName}
							</Text>
						) : null}
						{timing || limit.model ? (
							<Text className="text-muted-foreground text-sm">
								{[limit.model, timing].filter(Boolean).join(" · ")}
							</Text>
						) : null}
						{accountsError ? (
							<Pressable
								accessibilityRole="button"
								disabled={locked}
								onPress={onRefresh}
							>
								<Text className="text-muted-foreground text-sm underline">
									{accountsError}
								</Text>
							</Pressable>
						) : null}
					</View>
					{busy ? <ActivityIndicator size="small" /> : null}
					{!resumeAtReset ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={t({
								message: "Dismiss the usage limit notice",
							})}
							hitSlop={10}
							disabled={locked}
							onPress={() => onRespond("dismiss")}
							className="p-1"
						>
							<Icon as={X} className="text-muted-foreground size-4" />
						</Pressable>
					) : null}
				</View>
				<View
					className={cn(
						"mt-2 flex-row flex-wrap gap-1",
						locked && "opacity-50",
					)}
				>
					{canSwitch ? (
						<Pressable
							accessibilityRole="button"
							disabled={locked}
							onPress={() => setPicking(true)}
							className="bg-primary min-h-11 max-w-full justify-center rounded-full px-4 active:opacity-60"
						>
							<Text className="text-primary-foreground text-center text-sm font-semibold">
								{t({ message: "Switch account" })}
							</Text>
						</Pressable>
					) : null}
					<Pressable
						accessibilityRole="button"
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
						className={cn(
							"min-h-11 max-w-full justify-center rounded-full px-3 active:opacity-60",
							!canSwitch && "bg-primary",
						)}
					>
						<Text
							className={cn(
								"text-center text-sm font-semibold",
								!canSwitch && "text-primary-foreground",
							)}
						>
							{resumeAtReset
								? t({ message: "Cancel the automatic resume" })
								: waiting
									? t({ message: "Resume at reset" })
									: t({ message: "Try again" })}
						</Text>
					</Pressable>
				</View>
			</ScrollView>
		</View>
	);
}
