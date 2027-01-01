import { useLingui } from "@lingui/react/macro";
import { TriangleAlert, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

export function OutOfMemoryNotice({
	sizeName,
	memoryGb,
	suggestedName,
	onResize,
	onDismiss,
}: {
	sizeName: string;
	memoryGb: string;
	/** Null when the plan offers nothing larger. */
	suggestedName: string | null;
	onResize: () => void;
	onDismiss: () => void;
}) {
	const { t } = useLingui();
	return (
		<View
			accessibilityRole="alert"
			className="border-destructive/40 bg-destructive/10 flex-row items-start gap-3 border-t px-4 py-2.5"
		>
			<Icon as={TriangleAlert} className="text-destructive mt-0.5 size-4" />
			<View className="flex-1 gap-1.5">
				<Text className="text-xs leading-4">
					{t({
						message: `Out of memory: the box is close to not responding. ${sizeName} has ${memoryGb} GB.`,
					})}
				</Text>
				{suggestedName ? (
					<Pressable
						accessibilityRole="button"
						className="self-start active:opacity-60"
						hitSlop={8}
						onPress={onResize}
					>
						<Text className="text-xs font-semibold">
							{t({ message: `Resize to ${suggestedName}` })}
						</Text>
					</Pressable>
				) : null}
			</View>
			<Pressable
				accessibilityLabel={t({ message: "Dismiss" })}
				accessibilityRole="button"
				className="active:opacity-60"
				hitSlop={12}
				onPress={onDismiss}
			>
				<Icon as={X} className="text-muted-foreground size-4" />
			</Pressable>
		</View>
	);
}
