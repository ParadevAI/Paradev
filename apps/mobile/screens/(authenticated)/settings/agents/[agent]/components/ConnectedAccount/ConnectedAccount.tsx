import { Trans } from "@lingui/react/macro";
import { CheckCircle2 } from "lucide-react-native";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

export function ConnectedAccount({
	summary,
	manual,
	removing,
	onChange,
	onRemove,
}: {
	summary: string;
	/** The person's own script signs the agent in; nothing is stored. */
	manual: boolean;
	removing: boolean;
	onChange: () => void;
	onRemove: () => void;
}) {
	return (
		<View className="gap-4">
			<View className="flex-row items-center gap-3 rounded-xl bg-muted p-4">
				{manual ? (
					<Text className="font-medium">{summary}</Text>
				) : (
					<>
						<Icon as={CheckCircle2} className="size-5 text-emerald-400" />
						<View className="min-w-0 flex-1">
							<Text className="font-medium">
								<Trans>Connected</Trans>
							</Text>
							<Text variant="muted" numberOfLines={2} ellipsizeMode="middle">
								{summary}
							</Text>
						</View>
					</>
				)}
			</View>
			<Button variant="secondary" disabled={removing} onPress={onChange}>
				<Text>
					<Trans>Change account</Trans>
				</Text>
			</Button>
			<Button variant="ghost" disabled={removing} onPress={onRemove}>
				<Text className="text-destructive">
					<Trans>Remove</Trans>
				</Text>
			</Button>
		</View>
	);
}
