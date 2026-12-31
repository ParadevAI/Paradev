import { Trans, useLingui } from "@lingui/react/macro";
import { MAX_ENVIRONMENT_REPOSITORIES } from "@superset/shared/cloud-environments";
import { type ReactNode, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useEnlargedText } from "@/hooks/useEnlargedText";
import { useReadableInset } from "@/hooks/useReadableInset";
import { useTheme } from "@/hooks/useTheme";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";
import { arrangeRepositories } from "../../utils/arrangeRepositories";
import type { SyncAnswer } from "../../utils/syncAnswer";
import { RepositoryRow } from "../RepositoryRow";

export function PickRepositories<T extends { id: string; fullName: string }>({
	repositories,
	source,
	sync,
	isStarting,
	onRetry,
	onSetUp,
	onSave,
}: {
	repositories: readonly T[];
	/** Where the list comes from, shown under it. */
	source: ReactNode;
	sync: SyncAnswer;
	isStarting: boolean;
	onRetry: () => void;
	/** The primary repository comes first. */
	onSetUp: (repositories: readonly [T, ...T[]]) => void;
	onSave: (repositories: readonly [T, ...T[]]) => void;
}) {
	const { t } = useLingui();
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	const enlargedText = useEnlargedText();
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
	const tooMany = selected.length > MAX_ENVIRONMENT_REPOSITORIES;
	const disabled = !primary || tooMany || isStarting;

	const header = (
		<View
			className="gap-3 pb-2 pt-3"
			style={{ paddingHorizontal: enlargedText ? 0 : readableInset }}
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
				className="h-auto min-h-10 sm:h-auto"
				autoCapitalize="none"
				autoCorrect={false}
				onChangeText={setSearch}
				placeholder={t({ message: "Search repositories..." })}
				value={search}
			/>
		</View>
	);
	const actions = (
		<View
			className="border-border gap-2 border-t pt-3"
			style={{
				paddingBottom: insets.bottom + 12,
				paddingHorizontal: enlargedText ? 0 : readableInset,
			}}
		>
			<Text
				className="text-center text-xs"
				style={{ color: theme.mutedForeground }}
			>
				{selected.length === 0 ? (
					<Trans>Select at least one repository</Trans>
				) : tooMany ? (
					<Trans>
						Select at most {MAX_ENVIRONMENT_REPOSITORIES} repositories
					</Trans>
				) : (
					<Trans>{selected.length} selected</Trans>
				)}
			</Text>
			<Button
				className="h-auto min-h-10 sm:h-auto"
				disabled={disabled}
				onPress={() => primary && onSetUp([primary, ...others])}
			>
				<Text className="text-center">
					{isStarting ? (
						<Trans>Starting…</Trans>
					) : (
						<Trans>Set up with agent</Trans>
					)}
				</Text>
			</Button>
			<Button
				className="h-auto min-h-10 sm:h-auto"
				disabled={disabled}
				variant="ghost"
				onPress={() => primary && onSave([primary, ...others])}
			>
				<Text className="text-center">
					<Trans>Save without setup</Trans>
				</Text>
			</Button>
		</View>
	);

	return (
		<View className="bg-background flex-1">
			{enlargedText ? null : header}
			<FlatList
				automaticallyAdjustKeyboardInsets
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
					sync === "failed" ? (
						<LoadFailedNotice
							message={t({
								message: "Could not load repositories from GitHub.",
							})}
							onRetry={onRetry}
						/>
					) : sync === "loading" || repositories.length > 0 ? (
						<Text
							className="py-6 text-center text-sm"
							style={{ color: theme.mutedForeground }}
						>
							{sync === "loading" ? (
								<Trans>Loading repositories...</Trans>
							) : (
								<Trans>No repositories found.</Trans>
							)}
						</Text>
					) : undefined
				}
				// Large text would leave the list no height between them.
				ListHeaderComponent={enlargedText ? header : undefined}
				ListFooterComponent={
					<View className="gap-4 pt-4">
						{source}
						{enlargedText ? actions : null}
					</View>
				}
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
			{enlargedText ? null : actions}
		</View>
	);
}
