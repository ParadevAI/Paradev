import { Trans, useLingui } from "@lingui/react/macro";
import { BRAND } from "@superset/shared/brand";
import { Laptop } from "lucide-react-native";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { HintRow } from "../../../HintRow";
import { StepNumber } from "../StepNumber";

export function HostSetupSteps({
	hostName,
	onOpenGuide,
}: {
	hostName: string;
	onOpenGuide: () => void;
}) {
	const { t } = useLingui();
	const appName = BRAND.NAME;

	return (
		<View className="grow items-center justify-center gap-6 px-8">
			<View className="bg-muted size-14 items-center justify-center rounded-full">
				<Icon
					as={Laptop}
					className="text-foreground size-7"
					strokeWidth={1.5}
				/>
			</View>
			<View className="items-center gap-2">
				<Text className="text-center text-lg font-semibold">
					<Trans>One step left</Trans>
				</Text>
				<Text className="text-center text-sm leading-5 text-muted-foreground">
					{t({
						message: `We found ${hostName}. Turn on Remote Access there to finish.`,
					})}
				</Text>
			</View>
			<View className="border-border bg-card w-full max-w-md rounded-2xl border px-4">
				<HintRow leading={<StepNumber step={1} />}>
					<Trans>Open {appName} on that computer</Trans>
				</HintRow>
				<HintRow leading={<StepNumber step={2} />}>
					<Trans>Go to Settings, then Remote Access</Trans>
				</HintRow>
				<HintRow leading={<StepNumber step={3} />} isLast>
					<Trans>Turn on “Allow remote access to this device via relay”</Trans>
				</HintRow>
			</View>
			<View className="items-center gap-1">
				<View className="flex-row items-center gap-2">
					<Spinner />
					<Text className="text-sm text-muted-foreground">
						<Trans>Waiting for it to connect…</Trans>
					</Text>
				</View>
				<Button
					className="h-auto min-h-10"
					variant="link"
					onPress={onOpenGuide}
				>
					<Text>
						<Trans>Read the setup guide</Trans>
					</Text>
				</Button>
			</View>
		</View>
	);
}
