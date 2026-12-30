import { Trans, useLingui } from "@lingui/react/macro";
import { BRAND } from "@superset/shared/brand";
import { CloudOff, Moon, Power, ToggleLeft } from "lucide-react-native";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { HintRow } from "../HintRow";

export function HostOfflineNotice({
	hostName,
	lastSeen,
	checking,
	onRetry,
	onSwitchHost,
}: {
	hostName: string;
	lastSeen: string;
	checking: boolean;
	onRetry: () => void;
	/** Absent when there is no other host to switch to. */
	onSwitchHost?: () => void;
}) {
	const { t } = useLingui();
	const appName = BRAND.NAME;

	return (
		<View className="grow items-center justify-center gap-6 px-8">
			<View className="bg-muted size-14 items-center justify-center rounded-full">
				<Icon
					as={CloudOff}
					className="text-muted-foreground size-7"
					strokeWidth={1.5}
				/>
			</View>
			<View className="items-center gap-2">
				<Text className="text-center text-lg font-semibold">
					{t({
						message: `${hostName} is offline`,
					})}
				</Text>
				<Text className="text-center text-sm leading-5 text-muted-foreground">
					{t({ message: `Last seen ${lastSeen}` })}
				</Text>
			</View>
			<View className="border-border bg-card w-full max-w-md rounded-2xl border px-4">
				<HintRow
					leading={<Icon as={Moon} className="text-muted-foreground size-4" />}
				>
					<Trans>It may be asleep</Trans>
				</HintRow>
				<HintRow
					leading={<Icon as={Power} className="text-muted-foreground size-4" />}
				>
					<Trans>{appName} may be closed</Trans>
				</HintRow>
				<HintRow
					leading={
						<Icon as={ToggleLeft} className="text-muted-foreground size-4" />
					}
					isLast
				>
					<Trans>Remote Access may be off</Trans>
				</HintRow>
			</View>
			<View className="items-center gap-1">
				<Button
					className="h-auto min-h-10"
					variant="secondary"
					disabled={checking}
					onPress={onRetry}
				>
					<Text>
						{checking
							? t({ message: "Checking…" })
							: t({ message: "Try again" })}
					</Text>
				</Button>
				{onSwitchHost ? (
					<Button
						className="h-auto min-h-10"
						variant="link"
						onPress={onSwitchHost}
					>
						<Text>
							<Trans>Switch host</Trans>
						</Text>
					</Button>
				) : null}
			</View>
		</View>
	);
}
