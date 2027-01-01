import { Trans, useLingui } from "@lingui/react/macro";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { CheckCircle2, MessageSquare } from "lucide-react-native";
import { FlatList, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { HeaderToolbar } from "@/lib/navigation";
import { PressableScale } from "@/screens/(authenticated)/components/PressableScale";
import { FileStatusBadge } from "../components/FileStatusBadge";
import { HostReadState } from "../components/HostReadState";
import { useViewedPaths } from "../files-changed/stores/viewedFilesStore";
import { useChangeset } from "../hooks/useChangeset";
import { useReviewedTurn } from "../hooks/useReviewedTurn";
import type { ChangesetFile } from "../hooks/useWorkspaceChangeset";
import { useDiffViewStore } from "../stores/diffViewStore";
import {
	NO_COMMENTS,
	useDraftCommentsStore,
} from "../stores/draftCommentsStore";

function splitPath(path: string): { name: string; dir: string | null } {
	const separator = path.lastIndexOf("/");
	if (separator === -1) return { name: path, dir: null };
	return { name: path.slice(separator + 1), dir: path.slice(0, separator) };
}

export function JumpToFileSheet() {
	const { t } = useLingui();
	const { id } = useLocalSearchParams<{ id: string }>();
	const router = useRouter();
	const workspaceId = id ?? "";

	const turn = useReviewedTurn();
	const changeset = useChangeset(workspaceId || null, turn);
	const requestJump = useDiffViewStore((state) => state.requestJump);
	const comments = useDraftCommentsStore(
		(state) => state.commentsByWorkspace[workspaceId] ?? NO_COMMENTS,
	);
	const viewedPaths = useViewedPaths(workspaceId, turn);

	const commentCounts = new Map<string, number>();
	for (const comment of comments) {
		commentCounts.set(comment.path, (commentCounts.get(comment.path) ?? 0) + 1);
	}
	const viewedSet = new Set(viewedPaths);

	const jump = (file: ChangesetFile) => {
		requestJump(file.path);
		router.back();
	};

	return (
		<>
			<Stack.Screen
				options={{
					title: t({
						message: "Jump to file",
					}),
				}}
			/>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="close"
					accessibilityLabel={t({
						message: "Close",
					})}
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<FlatList
				className="bg-background flex-1"
				contentInsetAdjustmentBehavior="automatic"
				contentContainerClassName="pb-8 pt-1"
				data={changeset.files}
				keyExtractor={(file) => file.path}
				renderItem={({ item: file }) => {
					const { name, dir } = splitPath(file.path);
					const commentCount = commentCounts.get(file.path) ?? 0;
					return (
						<PressableScale
							className="border-border/50 flex-row items-center gap-3 border-b px-4 py-3"
							onPress={() => jump(file)}
						>
							<FileStatusBadge status={file.status} />
							<View className="min-w-0 flex-1">
								<Text className="font-semibold text-[14px]" numberOfLines={1}>
									{name}
								</Text>
								{dir ? (
									<Text
										className="text-muted-foreground text-[11.5px]"
										numberOfLines={1}
									>
										{dir}
									</Text>
								) : null}
							</View>
							{viewedSet.has(file.path) ? (
								<Icon as={CheckCircle2} className="text-green-500 size-4" />
							) : null}
							<View className="items-end gap-1">
								{file.additions !== null && file.deletions !== null ? (
									<View className="flex-row items-center gap-1">
										<Text className="text-green-500 font-medium text-[12px]">
											+{file.additions}
										</Text>
										<Text className="text-red-500 font-medium text-[12px]">
											−{file.deletions}
										</Text>
									</View>
								) : null}
								{commentCount > 0 ? (
									<View className="flex-row items-center gap-1">
										<Icon
											as={MessageSquare}
											className="text-muted-foreground size-3"
										/>
										<Text className="text-muted-foreground font-semibold text-[11px]">
											{commentCount}
										</Text>
									</View>
								) : null}
							</View>
						</PressableScale>
					);
				}}
				ListEmptyComponent={
					changeset.status === "ready" ? (
						<View className="items-center py-16">
							<Text className="text-muted-foreground text-sm">
								<Trans>No changed files.</Trans>
							</Text>
						</View>
					) : (
						<HostReadState
							message={t({ message: "Could not load the changes." })}
							onRetry={changeset.refetch}
							status={changeset.status}
						/>
					)
				}
			/>
		</>
	);
}
