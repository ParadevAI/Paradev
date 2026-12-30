import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams } from "expo-router";
import { useRef } from "react";
import type { ViewInstance } from "react-native";
import { ScrollView, Share, View } from "react-native";
import { CodeBlockContent } from "@/components/ai-elements/code-block";
import { Text } from "@/components/ui/text";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { HeaderToolbar } from "@/lib/navigation";
import {
	anchorOf,
	ToolbarAnchor,
} from "@/screens/(authenticated)/components/ToolbarAnchor";
import { HostReadState } from "../components/HostReadState";
import type { ChangesetSource } from "../hooks/useWorkspaceChangeset";
import { useWorkspaceHostUrl } from "../hooks/useWorkspaceHostUrl";
import { hostReadStatus } from "../utils/hostReadStatus";
import { languageForPath } from "../utils/languageForPath";

export function FileViewerScreen() {
	const { t } = useLingui();
	const { id, path, source } = useLocalSearchParams<{
		id: string;
		path: string;
		source?: string;
	}>();
	const { hostUrl, isResolving, retryHost } = useWorkspaceHostUrl(id ?? null);

	const category = (source ?? "unstaged") as ChangesetSource;
	const shareAnchorRef = useRef<ViewInstance>(null);

	const query = useQuery({
		// Distinct from the files-changed screen's diff-row cache: same procedure,
		// different cached shape (raw file pair vs computed rows).
		queryKey: ["workspace-file-contents", id ?? null, category, path] as const,
		enabled: hostUrl !== null && !!id && !!path,
		staleTime: 15_000,
		retry: 1,
		networkMode: "always" as const,
		queryFn: () =>
			getHostServiceClientByUrl(hostUrl as string).git.getDiff.query({
				workspaceId: id as string,
				path: path as string,
				category,
			}),
	});

	const status = hostReadStatus({
		hostUrl,
		isResolving,
		hasData: query.data !== undefined,
		hasFailed: query.errorUpdatedAt > 0,
	});
	const contents = query.data?.newFile.contents ?? "";
	const fileName = path?.split("/").pop() ?? t({ message: "File" });
	const directory = path?.includes("/")
		? path.slice(0, path.lastIndexOf("/"))
		: null;

	return (
		<>
			<Stack.Screen options={{ title: fileName }}>
				<Stack.Title asChild>
					<View className="max-w-72 items-center">
						<Text className="font-semibold text-[15px]" numberOfLines={1}>
							{fileName}
						</Text>
						{directory ? (
							<Text
								className="text-muted-foreground text-[10.5px]"
								numberOfLines={1}
							>
								{directory}
							</Text>
						) : null}
					</View>
				</Stack.Title>
				<HeaderToolbar placement="right">
					<HeaderToolbar.Menu
						icon="more"
						accessibilityLabel={t({
							message: "File actions",
						})}
					>
						<HeaderToolbar.MenuAction
							icon="copy"
							onPress={() => void Clipboard.setStringAsync(path ?? "")}
						>
							{t({
								message: "Copy relative path",
							})}
						</HeaderToolbar.MenuAction>
						<HeaderToolbar.MenuAction
							icon="copy"
							onPress={() => void Clipboard.setStringAsync(fileName)}
						>
							{t({
								message: "Copy file name",
							})}
						</HeaderToolbar.MenuAction>
						<HeaderToolbar.MenuAction
							icon="share"
							onPress={() =>
								void Share.share(
									{ message: contents },
									{ anchor: anchorOf(shareAnchorRef) },
								)
							}
						>
							{t({ message: "Share via…" })}
						</HeaderToolbar.MenuAction>
					</HeaderToolbar.Menu>
				</HeaderToolbar>
			</Stack.Screen>
			<ScrollView
				className="bg-background flex-1"
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={{ paddingBottom: 48 }}
			>
				{status !== "ready" ? (
					<HostReadState
						message={t({ message: "Could not load this file." })}
						onRetry={hostUrl === null ? retryHost : query.refetch}
						status={status}
					/>
				) : contents.length === 0 ? (
					<View className="items-center px-10 py-20">
						<Text className="text-muted-foreground text-center text-sm">
							<Trans>This file is empty or was deleted.</Trans>
						</Text>
					</View>
				) : (
					<CodeBlockContent
						code={contents}
						language={languageForPath(path ?? "")}
						showLineNumbers
					/>
				)}
			</ScrollView>
			<ToolbarAnchor ref={shareAnchorRef} />
		</>
	);
}
