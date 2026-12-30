import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans } from "@lingui/react/macro";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";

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
	return (
		<View className="flex-row items-center gap-2.5">
			<Pressable
				accessibilityLabel={fullName}
				accessibilityRole="checkbox"
				accessibilityState={{ checked }}
				className="flex-1 flex-row items-center gap-2.5 py-3 active:opacity-60"
				onPress={onToggle}
				ph-label="new-environment-repository-row"
			>
				<Ionicons
					name={checked ? "checkmark-circle" : "ellipse-outline"}
					size={20}
					color={checked ? theme.primary : theme.mutedForeground}
				/>
				<Text className="flex-1 text-sm font-medium" numberOfLines={1}>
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
