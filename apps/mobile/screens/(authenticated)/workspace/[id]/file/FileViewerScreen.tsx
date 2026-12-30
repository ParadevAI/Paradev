import { Trans, useLingui } from "@lingui/react/macro";
import { getFileExtension } from "@superset/shared/media-files";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useRef } from "react";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import { ActivityIndicator, ScrollView, Share, View } from "react-native";
import { Text } from "@/components/ui/text";
import { HeaderToolbar } from "@/lib/navigation";
import {
	anchorOf,
	ToolbarAnchor,
} from "@/screens/(authenticated)/components/ToolbarAnchor";
import type { ChangesetSource } from "../hooks/useWorkspaceChangeset";
import { FileCode } from "./components/FileCode";
import { FileNotice } from "./components/FileNotice";
import { useWorkspaceFile } from "./hooks/useWorkspaceFile";

/** Room above the cited line, for the header and the lines before it. */
const LINE_CONTEXT = 200;

export function FileViewerScreen() {
	const { t } = useLingui();
	const params = useLocalSearchParams<{
		id: string;
		path: string;
		source?: ChangesetSource;
		line?: string;
	}>();
	const requestedPath = params.path ?? "";
	const { file, isError, isUnreachable } = useWorkspaceFile({
		workspaceId: params.id ?? null,
		path: requestedPath,
		source: params.source,
	});
	const shareAnchorRef = useRef<ViewInstance>(null);
	const scrollRef = useRef<ScrollViewInstance>(null);
	const showLine = useCallback((y: number) => {
		if (y > LINE_CONTEXT)
			scrollRef.current?.scrollTo({ y: y - LINE_CONTEXT, animated: false });
	}, []);

	const path = file && file.kind !== "missing" ? file.path : requestedPath;
	const line = Number(params.line) || undefined;
	const contents = file?.kind === "text" ? file.contents : "";
	const fileName = path.split("/").pop() || t({ message: "File" });
	const directory = path.includes("/")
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
							onPress={() => void Clipboard.setStringAsync(path)}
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
						{contents ? (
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
						) : null}
					</HeaderToolbar.Menu>
				</HeaderToolbar>
			</Stack.Screen>
			<ScrollView
				ref={scrollRef}
				className="bg-background flex-1"
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={{ paddingBottom: 48 }}
			>
				{isUnreachable ? (
					<FileNotice>
						<Trans>Could not reach the workspace host</Trans>
					</FileNotice>
				) : isError && !file ? (
					<FileNotice>
						<Trans>Could not load this file.</Trans>
					</FileNotice>
				) : !file ? (
					<View className="items-center py-20">
						<ActivityIndicator />
					</View>
				) : file.kind === "missing" ? (
					<FileNotice>{t({ message: `Path not found: ${path}` })}</FileNotice>
				) : file.kind === "folder" ? (
					<FileNotice>
						<Trans>Folders can't be opened here.</Trans>
					</FileNotice>
				) : file.kind === "binary" ? (
					<FileNotice>
						<Trans>Binary file. Cannot display</Trans>
					</FileNotice>
				) : file.kind === "too-large" ? (
					<FileNotice>
						<Trans>File is too large to preview</Trans>
					</FileNotice>
				) : file.kind === "image" ? (
					<Image
						accessibilityLabel={fileName}
						contentFit="contain"
						source={{
							uri: `data:image/${getFileExtension(path)};base64,${file.base64}`,
						}}
						style={{ width: "100%", aspectRatio: 1 }}
					/>
				) : contents.length === 0 ? (
					<FileNotice>
						<Trans>This file is empty or was deleted.</Trans>
					</FileNotice>
				) : (
					<FileCode
						contents={contents}
						line={line}
						onLineReady={showLine}
						path={path}
					/>
				)}
			</ScrollView>
			<ToolbarAnchor ref={shareAnchorRef} />
		</>
	);
}
