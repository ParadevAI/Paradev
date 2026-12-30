import { Trans, useLingui } from "@lingui/react/macro";
import { type ReactNode, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useReadableInset } from "@/hooks/useReadableInset";
import { useTheme } from "@/hooks/useTheme";
import { arrangeRepositories } from "../../utils/arrangeRepositories";
import { RepositoryRow } from "../RepositoryRow";

export function PickRepositories<T extends { id: string; fullName: string }>({
	repositories,
	source,
	isLoading,
	isStarting,
	onSetUp,
	onSave,
}: {
	repositories: readonly T[];
	/** Where the list comes from, shown under it. */
	source: ReactNode;
	/** The first sync from GitHub has not finished. */
	isLoading: boolean;
	isStarting: boolean;
	/** The primary repository comes first. */
	onSetUp: (repositories: readonly [T, ...T[]]) => void;
	onSave: (repositories: readonly [T, ...T[]]) => void;
}) {
	const { t } = useLingui();
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	const readableInset = useReadableInset(24);
	const [search, setSearch] = useState("");
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const { selected, shown } = useMemo(
		() => arrangeRepositories(repositories, selectedIds, search),
		[repositories, selectedIds, search],
	);

	const toggle = (id: string) =>
		setSelectedIds((ids) =>
			ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
		);
	const makePrimary = (id: string) =>
		setSelectedIds((ids) => [id, ...ids.filter((other) => other !== id)]);
	const markOf = (id: string) => {
		const position = selected.findIndex((repository) => repository.id === id);
		if (selected.length < 2 || position < 0) return null;
		return position === 0 ? "primary" : "makePrimary";
	};
	const [primary, ...others] = selected;
	const disabled = !primary || isStarting;

	return (
		<View className="bg-background flex-1">
			<View
				className="gap-3 pb-2 pt-3"
				style={{ paddingHorizontal: readableInset }}
			>
				<Text
					className="text-sm leading-5"
					style={{ color: theme.mutedForeground }}
				>
					<Trans>
						Pick repositories. An agent then gets them installed and running in
						the cloud.
					</Trans>
				</Text>
				<Input
					autoCapitalize="none"
					autoCorrect={false}
					onChangeText={setSearch}
					placeholder={t({ message: "Search repositories..." })}
					value={search}
				/>
			</View>
			<FlatList
				className="flex-1"
				contentContainerStyle={{
					paddingBottom: 16,
					paddingHorizontal: readableInset,
				}}
				data={shown}
				keyboardDismissMode="on-drag"
				keyboardShouldPersistTaps="handled"
				keyExtractor={(repository) => repository.id}
				ListEmptyComponent={
					isLoading || repositories.length > 0 ? (
						<Text
							className="py-6 text-center text-sm"
							style={{ color: theme.mutedForeground }}
						>
							{isLoading ? (
								<Trans>Loading repositories...</Trans>
							) : (
								<Trans>No repositories found.</Trans>
							)}
						</Text>
					) : undefined
				}
				ListFooterComponent={<View className="pt-4">{source}</View>}
				renderItem={({ item }) => (
					<RepositoryRow
						checked={selectedIds.includes(item.id)}
						fullName={item.fullName}
						mark={markOf(item.id)}
						onMakePrimary={() => makePrimary(item.id)}
						onToggle={() => toggle(item.id)}
					/>
				)}
			/>
			<View
				className="border-border gap-2 border-t pt-3"
				style={{
					paddingBottom: insets.bottom + 12,
					paddingHorizontal: readableInset,
				}}
			>
				<Text
					className="text-center text-xs"
					style={{ color: theme.mutedForeground }}
				>
					{selected.length === 0 ? (
						<Trans>Select at least one repository</Trans>
					) : (
						<Trans>{selected.length} selected</Trans>
					)}
				</Text>
				<Button
					disabled={disabled}
					onPress={() => primary && onSetUp([primary, ...others])}
				>
					<Text>
						{isStarting ? (
							<Trans>Starting…</Trans>
						) : (
							<Trans>Set up with agent</Trans>
						)}
					</Text>
				</Button>
				<Button
					disabled={disabled}
					variant="ghost"
					onPress={() => primary && onSave([primary, ...others])}
				>
					<Text>
						<Trans>Save without setup</Trans>
					</Text>
				</Button>
			</View>
		</View>
	);
}
