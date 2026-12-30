import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans } from "@lingui/react/macro";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { useEnlargedText } from "@/hooks/useEnlargedText";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

export function RepositoryRow({
	fullName,
	checked,
	mark,
	onToggle,
	onMakePrimary,
}: {
	fullName: string;
	checked: boolean;
	/** The primary repository is the one a workspace opens on. */
	mark: "primary" | "makePrimary" | null;
	onToggle: () => void;
	onMakePrimary: () => void;
}) {
	const theme = useTheme();
	const enlargedText = useEnlargedText();
	return (
		<View
			className={enlargedText ? undefined : "flex-row items-center gap-2.5"}
		>
			<Pressable
				accessibilityLabel={fullName}
				accessibilityRole="checkbox"
				accessibilityState={{ checked }}
				className={cn(
					"flex-row items-center gap-2.5 py-3 active:opacity-60",
					!enlargedText && "flex-1",
				)}
				onPress={onToggle}
				ph-label="new-environment-repository-row"
			>
				<Ionicons
					name={checked ? "checkmark-circle" : "ellipse-outline"}
					size={20}
					color={checked ? theme.primary : theme.mutedForeground}
				/>
				<Text
					className="flex-1 text-sm font-medium"
					ellipsizeMode="middle"
					numberOfLines={enlargedText ? undefined : 1}
				>
					{fullName}
				</Text>
			</Pressable>
			{mark === "primary" ? (
				<Text className="text-xs" style={{ color: theme.mutedForeground }}>
					<Trans>Primary</Trans>
				</Text>
			) : null}
			{mark === "makePrimary" ? (
				<Pressable
					accessibilityRole="button"
					className="py-3 active:opacity-60"
					onPress={onMakePrimary}
				>
					<Text className="text-xs font-medium">
						<Trans>Make primary</Trans>
					</Text>
				</Pressable>
			) : null}
		</View>
	);
}
