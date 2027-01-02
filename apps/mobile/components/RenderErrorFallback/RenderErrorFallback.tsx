import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

/** Uses `i18n._`, not `useLingui`: the root boundary renders it outside I18nProvider. */
export function RenderErrorFallback({
	onRetry,
	onGoHome,
}: {
	onRetry: () => void;
	/** Absent when there is no Home to go to. */
	onGoHome?: () => void;
}) {
	return (
		<View className="bg-background flex-1 items-center justify-center gap-6 px-8 py-6">
			<View className="bg-muted size-14 items-center justify-center rounded-full">
				<Icon
					as={TriangleAlert}
					className="text-muted-foreground size-7"
					strokeWidth={1.5}
				/>
			</View>
			<View className="items-center gap-2">
				<Text className="text-center text-lg font-semibold">
					{i18n._(msg({ message: "Something went wrong" }))}
				</Text>
				<Text className="text-muted-foreground text-center text-sm leading-5">
					{i18n._(msg({ message: "This screen could not be shown." }))}
				</Text>
			</View>
			<View className="items-center gap-1">
				<Button
					className="h-auto min-h-10"
					variant="secondary"
					onPress={onRetry}
				>
					<Text>{i18n._(msg({ message: "Try again" }))}</Text>
				</Button>
				{onGoHome ? (
					<Button className="h-auto min-h-10" variant="link" onPress={onGoHome}>
						<Text>{i18n._(msg({ message: "Go home" }))}</Text>
					</Button>
				) : null}
			</View>
		</View>
	);
}
