import { useLingui } from "@lingui/react/macro";
import { formatPercent } from "@superset/i18n/format";
import { Check, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import {
	Modal,
	Pressable,
	ScrollView,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import type { HostServiceClient } from "@/lib/host-service/client";

export type ChatAccounts = NonNullable<
	Awaited<ReturnType<HostServiceClient["usage"]["chatAccounts"]["query"]>>
>;

interface Props {
	accounts: ChatAccounts;
	providerLabel: string;
	onClose: () => void;
	onSwitch: (key: string) => void;
	disabled: boolean;
}

export function AccountPicker({
	accounts,
	providerLabel,
	onClose,
	onSwitch,
	disabled,
}: Props) {
	const { t } = useLingui();
	const { fontScale } = useWindowDimensions();
	const stacked = fontScale > 1.5;
	const { bottom } = useSafeAreaInsets();
	const [selected, setSelected] = useState<string>();
	const choice = accounts.choices.find((a) => a.key === selected);
	const accountLabel = choice?.name;
	return (
		<Modal transparent animationType="fade" visible onRequestClose={onClose}>
			<View
				className="flex-1 justify-end bg-black/50 px-3"
				style={{ paddingBottom: bottom + 12 }}
			>
				<Pressable
					className="absolute inset-0"
					onPress={onClose}
					accessible={false}
				/>
				<View
					className="bg-secondary border-border max-h-[80%] gap-3 rounded-3xl border p-4"
					accessibilityViewIsModal
				>
					<ScrollView
						key={choice?.key ?? "accounts"}
						className="shrink"
						keyboardShouldPersistTaps="handled"
						contentContainerClassName="gap-3"
					>
						<Text
							accessibilityRole="header"
							className="text-center text-lg font-semibold"
						>
							{choice
								? t({ message: `Continue this chat with ${accountLabel}?` })
								: t({ message: "Switch account" })}
						</Text>
						{choice ? (
							<>
								<Text className="text-center text-base">
									{t({
										message: `New ${providerLabel} agents will use ${accountLabel}.`,
									})}
								</Text>
								<Pressable
									disabled={disabled}
									accessibilityRole="button"
									className="bg-primary min-h-12 items-center justify-center rounded-full px-3 active:opacity-60"
									onPress={() => {
										onClose();
										onSwitch(choice.key);
									}}
								>
									<Text className="text-primary-foreground text-center text-base font-semibold">
										{t({ message: "Switch account" })}
									</Text>
								</Pressable>
							</>
						) : (
							<>
								{accounts.current ? (
									<View
										accessible
										className="flex-row items-center gap-3 border-b border-border py-3"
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
										<Pressable
											key={a.key}
											disabled={disabled}
											accessibilityRole="button"
											onPress={() => setSelected(a.key)}
											className={
												stacked
													? "gap-2 py-3 active:opacity-60"
													: "flex-row items-center gap-2 py-3 active:opacity-60"
											}
										>
											<View
												className={
													stacked ? "gap-0.5" : "min-w-0 flex-1 gap-0.5"
												}
											>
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
										</Pressable>
									);
								})}
							</>
						)}
					</ScrollView>
					<Pressable
						accessibilityRole="button"
						className="bg-background/50 min-h-12 items-center justify-center rounded-full px-3 active:opacity-60"
						onPress={onClose}
					>
						<Text className="text-base font-medium">
							{t({ message: "Cancel" })}
						</Text>
					</Pressable>
				</View>
			</View>
		</Modal>
	);
}
