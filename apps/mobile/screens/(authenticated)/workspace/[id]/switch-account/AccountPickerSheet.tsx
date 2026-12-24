import { useLingui } from "@lingui/react/macro";
import { formatPercent } from "@superset/i18n/format";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Check, ChevronRight } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { HeaderToolbar } from "@/lib/navigation";
import { useActiveChat } from "../stores/activeChatStore";

export function AccountPickerSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const { session, hitAtMs } = useLocalSearchParams<{
		session?: string;
		hitAtMs?: string;
	}>();
	const { accountPicker } = useActiveChat(session);
	const { fontScale, height, width } = useWindowDimensions();
	const stacked = fontScale > 1.5;
	const [selected, setSelected] = useState<string>();
	const picker =
		accountPicker && String(accountPicker.hitAtMs) === hitAtMs
			? accountPicker
			: undefined;
	useEffect(() => {
		if (!picker && router.canGoBack()) router.back();
	}, [picker, router]);
	if (!picker) return null;
	const { accounts, providerLabel, disabled, onSwitch } = picker;
	const choice = accounts.choices.find((a) => a.key === selected);
	const accountLabel = choice?.name;
	return (
		<>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="px-2 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
			>
				{accounts.current ? (
					<View
						accessible
						className="flex-row items-center gap-3 border-b border-border px-4 py-3"
					>
						<View className="flex-1 gap-0.5">
							<Text
								className="font-semibold"
								numberOfLines={2}
								ellipsizeMode="middle"
							>
								{accounts.current}
							</Text>
							<Text className="text-muted-foreground text-sm">
								{accounts.currentIsDefault
									? t({ message: "Default" })
									: t({ message: "Current" })}
							</Text>
						</View>
						{accounts.currentIsDefault ? (
							<Icon as={Check} className="text-foreground size-5" />
						) : null}
					</View>
				) : null}
				{accounts.choices.map((a) => {
					const percent =
						a.percent === null ? null : formatPercent(a.percent / 100);
					return (
						<Button
							variant="ghost"
							key={a.key}
							disabled={disabled}
							onPress={() => setSelected(a.key)}
							className={
								stacked
									? "h-auto flex-col items-stretch gap-2 py-3"
									: "h-auto gap-2 py-3"
							}
						>
							<View className={stacked ? "gap-0.5" : "min-w-0 flex-1 gap-0.5"}>
								<Text
									className="font-semibold"
									numberOfLines={2}
									ellipsizeMode="middle"
								>
									{a.name}
								</Text>
								<Text className="text-muted-foreground text-sm">
									{a.key === accounts.defaultKey
										? t({ message: "Default" })
										: a.managed
											? t({ message: "Managed" })
											: t({ message: "Local" })}
								</Text>
							</View>
							<Text
								className={
									stacked
										? "text-muted-foreground text-sm tabular-nums"
										: "text-muted-foreground max-w-[43%] text-right text-sm tabular-nums"
								}
							>
								{a.api
									? t({ message: "Billed per token" })
									: percent
										? t({ message: `${percent} used` })
										: t({ message: "Usage unavailable" })}
							</Text>
							{a.key === accounts.defaultKey ? (
								<Icon as={Check} className="text-foreground size-5" />
							) : !stacked ? (
								<Icon
									as={ChevronRight}
									className="text-muted-foreground size-4"
								/>
							) : null}
						</Button>
					);
				})}

				<AlertDialog
					open={!!choice}
					onOpenChange={(open) => {
						if (!open) setSelected(undefined);
					}}
				>
					{choice ? (
						<AlertDialogContent
							style={{
								width: Math.min(width - 40, 380),
								maxHeight: height * 0.85,
							}}
						>
							<ScrollView className="shrink">
								<AlertDialogHeader>
									<AlertDialogTitle className="text-center">
										{t({ message: `Continue this chat with ${accountLabel}?` })}
									</AlertDialogTitle>
									<AlertDialogDescription className="text-center">
										{choice.managed
											? t({
													message: `This chat and new ${providerLabel} agents will try ${accountLabel} first. Other accounts may be used and billed.`,
												})
											: t({
													message: `New ${providerLabel} agents will use ${accountLabel}.`,
												})}
									</AlertDialogDescription>
								</AlertDialogHeader>
							</ScrollView>
							<AlertDialogFooter>
								<AlertDialogCancel className="h-auto" style={{ minHeight: 44 }}>
									<Text className="shrink text-center">
										{t({ message: "Cancel" })}
									</Text>
								</AlertDialogCancel>
								<AlertDialogAction
									className="h-auto"
									style={{ minHeight: 44 }}
									disabled={disabled}
									onPress={() => {
										router.back();
										onSwitch(choice.key);
									}}
								>
									<Text className="shrink text-center">
										{t({ message: "Switch account" })}
									</Text>
								</AlertDialogAction>
							</AlertDialogFooter>
						</AlertDialogContent>
					) : null}
				</AlertDialog>
			</ScrollView>
		</>
	);
}
