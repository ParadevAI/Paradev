import { Plural, Trans } from "@lingui/react/macro";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";

/** How many repositories the GitHub App sees, and the ways to get more of them. */
export function RepositorySource({
	count,
	isOpening,
	isRefreshing,
	onAddMore,
	onRefresh,
}: {
	/** Null until a sync has answered. */
	count: number | null;
	isOpening: boolean;
	isRefreshing: boolean;
	onAddMore: () => void;
	/** Null when the failure notice offers it. */
	onRefresh: (() => void) | null;
}) {
	const theme = useTheme();
	return (
		<View className="gap-2">
			{count === null ? null : (
				<Text className="text-xs" style={{ color: theme.mutedForeground }}>
					{count === 0 ? (
						<Trans>
							The Paradev GitHub app cannot see any repositories yet.
						</Trans>
					) : count === 1 ? (
						<Trans>The Paradev GitHub app can see only 1 repository.</Trans>
					) : (
						<Plural
							value={count}
							one="# repository the Paradev GitHub app can see"
							other="# repositories the Paradev GitHub app can see"
						/>
					)}
				</Text>
			)}
			<View className="flex-row flex-wrap gap-2">
				<Button
					disabled={isOpening}
					className="h-auto min-h-9 py-1 sm:h-auto"
					size="sm"
					variant="secondary"
					onPress={onAddMore}
				>
					<Text>
						<Trans>Add repositories on GitHub</Trans>
					</Text>
				</Button>
				{onRefresh ? (
					<Button
						disabled={isRefreshing}
						className="h-auto min-h-9 py-1 sm:h-auto"
						size="sm"
						variant="ghost"
						onPress={onRefresh}
					>
						<Text>
							<Trans>Refresh repositories</Trans>
						</Text>
					</Button>
				) : null}
			</View>
		</View>
	);
}
