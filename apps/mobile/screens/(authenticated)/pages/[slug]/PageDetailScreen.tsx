import { Trans, useLingui } from "@lingui/react/macro";
import { usePageCommentThreads } from "@superset/cloud-client";
import { getInitials } from "@superset/shared/names";
import {
	type CommentAnchor,
	type FrameMessage,
	type FrameRect,
	PENDING_ANCHOR_ID,
} from "@superset/shared/page-comments-runtime";
import { pagePresenceUrl } from "@superset/shared/page-presence";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { env } from "@/lib/env";
import { errorCopy, isTransportError } from "@/lib/errors";
import { getHostAuthToken } from "@/lib/host/client";
import { contentScrollsUnderHeader, HeaderToolbar } from "@/lib/navigation";
import { pageUrlForSlug } from "@/lib/web-links";
import { PressableScale } from "@/screens/(authenticated)/components/PressableScale";
import { usePageActions } from "../hooks/usePageActions";
import { usePageQuery } from "../hooks/usePages";
import { CommentPin } from "./components/CommentPin";
import { PageFrame, type PageFrameHandle } from "./components/PageFrame";
import { PagePresence } from "./components/PagePresence";
import { usePageAccessQuery } from "./hooks/usePageSharing";
import { usePageCommentStore } from "./stores/pageCommentStore";
import { pinPointOf, stackPins } from "./utils/pinLayout";

interface Selection {
	anchor: CommentAnchor;
	rect: FrameRect;
}

function sameRects(
	a: Record<string, FrameRect>,
	b: Record<string, FrameRect>,
): boolean {
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	return keys.every((key) => {
		const left = a[key];
		const right = b[key];
		return (
			right !== undefined &&
			left.top === right.top &&
			left.left === right.left &&
			left.width === right.width &&
			left.height === right.height
		);
	});
}

interface PageDetailScreenProps {
	presentation?: "full" | "sheet";
}

export function PageDetailScreen({
	presentation = "full",
}: PageDetailScreenProps = {}) {
	const { t } = useLingui();
	const router = useRouter();
	const { slug, scrollY } = useLocalSearchParams<{
		slug: string;
		scrollY?: string;
	}>();
	const headerHeight = useHeaderHeight();
	const frameTop = contentScrollsUnderHeader ? headerHeight : 0;
	const access = usePageAccessQuery(slug);
	// Optimistic while loading: the server refuses a view-only reader's comment either way.
	const canComment = access.data?.canComment ?? true;
	const frameRef = useRef<PageFrameHandle>(null);
	const scrollYRef = useRef(0);
	const restoredScroll = useRef(false);

	const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	const [frameEpoch, setFrameEpoch] = useState(0);
	const [commentMode, setCommentMode] = useState(false);
	const [selection, setSelection] = useState<Selection | null>(null);
	const startCommentRef = useRef<(anchor: CommentAnchor) => boolean>(
		() => false,
	);
	const selectionRef = useRef(selection);
	selectionRef.current = selection;
	const [rects, setRects] = useState<Record<string, FrameRect>>({});

	const page = usePageQuery(slug);
	const pageId = page.data?.id;
	const actions = usePageActions(page.data, { onDeleted: router.back });
	const version = page.data?.version;
	const viewUrl = page.data?.viewUrl;
	const loaded = viewUrl !== undefined && loadedSrc === viewUrl;
	const frameFailed = viewUrl !== undefined && failedSrc === viewUrl;
	const offline = page.status === "pending" && page.fetchStatus === "paused";
	const pageError =
		page.data && isTransportError(page.error) ? null : page.error;

	const { threads, refetch: refetchComments } = usePageCommentThreads({
		pageId: pageId ?? "",
		version: version ?? 0,
	});
	const setPick = usePageCommentStore((state) => state.setPick);
	const clearPick = usePageCommentStore((state) => state.clear);
	const setFocusThreadId = usePageCommentStore(
		(state) => state.setFocusThreadId,
	);

	const unresolvedThreads = useMemo(
		() => threads.filter((thread) => !thread.resolved),
		[threads],
	);

	const presenceUrl = useCallback(async () => {
		const token = await getHostAuthToken().catch(() => null);
		return token && pageId
			? pagePresenceUrl({
					realtimeUrl: env.EXPO_PUBLIC_REALTIME_URL,
					pageId,
					token,
				})
			: null;
	}, [pageId]);

	const send = useCallback(
		(message: Parameters<PageFrameHandle["send"]>[0]) =>
			frameRef.current?.send(message),
		[],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: frameEpoch is a resend trigger, not a value read here
	useEffect(() => {
		send({
			type: "set-mode",
			enabled: commentMode,
			locked: selection !== null,
		});
	}, [commentMode, selection, frameEpoch, send]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: frameEpoch resends the anchor set to a runtime that just restarted
	useEffect(() => {
		send({
			type: "track",
			anchors: [
				...unresolvedThreads.flatMap((thread) =>
					thread.anchor ? [{ id: thread.id, anchor: thread.anchor }] : [],
				),
				...(selection
					? [{ id: PENDING_ANCHOR_ID, anchor: selection.anchor }]
					: []),
			],
		});
	}, [unresolvedThreads, selection, frameEpoch, send]);

	const selectionRect = selection
		? (rects[PENDING_ANCHOR_ID] ?? selection.rect)
		: null;

	useFocusEffect(
		useCallback(() => {
			setFrameEpoch((epoch) => epoch + 1);
			setSelection(null);
			clearPick();
			refetchComments();
		}, [clearPick, refetchComments]),
	);

	useEffect(() => {
		if (restoredScroll.current || !loaded) return;
		const y = Number(scrollY);
		if (!Number.isFinite(y) || y <= 0) return;
		restoredScroll.current = true;
		send({ type: "restore-scroll", y });
	}, [loaded, scrollY, send]);

	const onFrameMessage = useCallback((message: FrameMessage) => {
		if (message.type === "ready") setFrameEpoch((epoch) => epoch + 1);
		if (message.type === "scroll") scrollYRef.current = message.y;
		if (message.type === "rects") {
			const next: Record<string, FrameRect> = {};
			for (const entry of message.entries) {
				if (entry.rect) next[entry.id] = entry.rect;
			}
			setRects((previous) => (sameRects(previous, next) ? previous : next));
		}
		if (message.type === "pick") {
			if (!selectionRef.current) {
				if (!startCommentRef.current(message.anchor)) return;
				const next = { anchor: message.anchor, rect: message.rect };
				selectionRef.current = next;
				void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
				setSelection(next);
			}
		}
	}, []);

	const pins = useMemo(() => {
		const out: Array<{ id: string; point: { x: number; y: number } }> = [];
		for (const thread of unresolvedThreads) {
			const rect = rects[thread.id];
			if (rect && thread.anchor)
				out.push({ id: thread.id, point: pinPointOf(rect, thread.anchor) });
		}
		return out;
	}, [rects, unresolvedThreads]);

	const stackIndex = useMemo(() => stackPins(pins), [pins]);
	const pinPoints = useMemo(
		() => new Map(pins.map((pin) => [pin.id, pin.point])),
		[pins],
	);

	startCommentRef.current = useCallback(
		(anchor: CommentAnchor) => {
			if (!pageId || version === undefined) return false;
			setPick({ pageId, version, anchor });
			router.push({
				pathname: "/(authenticated)/pages/[slug]/comment",
				params: { slug },
			});
			return true;
		},
		[pageId, router, setPick, slug, version],
	);

	const openThread = useCallback(
		(threadId: string) => {
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
			setFocusThreadId(threadId);
			router.push({
				pathname: "/(authenticated)/pages/[slug]/comments",
				params: { slug },
			});
		},
		[router, setFocusThreadId, slug],
	);

	const retryFrame = useCallback(async () => {
		setFailedSrc(null);
		setLoadedSrc(null);
		const next = await page.refetch();
		if (next.data?.viewUrl === viewUrl) frameRef.current?.reload();
	}, [page, viewUrl]);

	return (
		<View className="bg-background flex-1">
			{presentation === "sheet" ? (
				<HeaderToolbar placement="left">
					<HeaderToolbar.Button
						icon="close"
						accessibilityLabel={t({ message: "Close" })}
						onPress={() => router.back()}
					/>
				</HeaderToolbar>
			) : null}

			<HeaderToolbar placement="right">
				{presentation === "sheet" ? (
					<HeaderToolbar.Button
						icon="expand"
						accessibilityLabel={t({ message: "Open full screen" })}
						onPress={() => {
							void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
							router.replace({
								pathname: "/(authenticated)/pages/[slug]",
								params: { slug, scrollY: String(scrollYRef.current) },
							});
						}}
					/>
				) : null}
				{canComment ? (
					<HeaderToolbar.Button
						icon={commentMode ? "commentModeOn" : "commentMode"}
						accessibilityLabel={
							commentMode
								? t({ message: "Leave comment mode" })
								: t({ message: "Comment on this page" })
						}
						onPress={() => {
							void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
							setSelection(null);
							setCommentMode((enabled) => !enabled);
						}}
					/>
				) : null}
				<HeaderToolbar.Button
					icon="comments"
					accessibilityLabel={t({ message: "Show all comments" })}
					onPress={() => {
						void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
						setFocusThreadId(null);
						router.push({
							pathname: "/(authenticated)/pages/[slug]/comments",
							params: { slug },
						});
					}}
				/>
				<HeaderToolbar.Menu
					icon="more"
					accessibilityLabel={t({ message: "Page actions" })}
				>
					<HeaderToolbar.MenuAction
						icon="share"
						onPress={() =>
							router.push({
								pathname: "/(authenticated)/pages/[slug]/share",
								params: { slug },
							})
						}
					>
						{t({ message: "Share" })}
					</HeaderToolbar.MenuAction>
					{actions ? (
						<HeaderToolbar.MenuAction icon="copy" onPress={actions.duplicate}>
							{t({ message: "Duplicate" })}
						</HeaderToolbar.MenuAction>
					) : null}
					{actions?.rename ? (
						<HeaderToolbar.MenuAction icon="rename" onPress={actions.rename}>
							{t({ message: "Rename" })}
						</HeaderToolbar.MenuAction>
					) : null}
					{actions?.remove ? (
						<HeaderToolbar.MenuAction
							icon="delete"
							destructive
							onPress={actions.remove}
						>
							{t({ message: "Delete" })}
						</HeaderToolbar.MenuAction>
					) : null}
				</HeaderToolbar.Menu>
			</HeaderToolbar>

			{pageError || offline ? (
				<View className="flex-1 items-center justify-center px-8">
					<Text className="text-center font-medium">
						{offline
							? t({ message: "You are offline" })
							: t({ message: "This page could not be opened" })}
					</Text>
					<Text className="text-muted-foreground mt-1 text-center text-sm">
						{offline
							? t({ message: "It will open once the connection is back." })
							: errorCopy(pageError)}
					</Text>
					{pageError && !offline ? (
						<View className="mt-6 flex-row gap-3">
							<Button onPress={() => void page.refetch()}>
								<Text>
									<Trans>Try again</Trans>
								</Text>
							</Button>
							<Button
								variant="secondary"
								onPress={() => {
									void WebBrowser.openBrowserAsync(pageUrlForSlug(slug));
								}}
							>
								<Text>
									<Trans>Open in browser</Trans>
								</Text>
							</Button>
						</View>
					) : null}
				</View>
			) : null}

			{viewUrl ? (
				<View
					className="flex-1"
					style={{ opacity: loaded && !frameFailed ? 1 : 0 }}
				>
					<PageFrame
						ref={frameRef}
						src={viewUrl}
						insetTop={frameTop}
						onMessage={onFrameMessage}
						onLoadEnd={() => {
							setLoadedSrc(viewUrl);
							setFrameEpoch((epoch) => epoch + 1);
						}}
						onError={() => setFailedSrc(viewUrl)}
					/>

					<View
						className="absolute inset-x-0 bottom-0 overflow-hidden"
						style={{ top: frameTop }}
						pointerEvents="box-none"
					>
						{unresolvedThreads.map((thread) => {
							const point = pinPoints.get(thread.id);
							if (!point) return null;
							return (
								<CommentPin
									key={thread.id}
									point={point}
									stackIndex={stackIndex[thread.id] ?? 0}
									initials={getInitials(thread.comments[0]?.authorName) || "?"}
									resolved={thread.resolved}
									active={false}
									onPress={() => openThread(thread.id)}
								/>
							);
						})}

						{selectionRect ? (
							<View
								pointerEvents="none"
								style={{
									left: selectionRect.left,
									top: selectionRect.top,
									width: selectionRect.width,
									height: selectionRect.height,
								}}
								className="absolute rounded-sm border border-blue-500 bg-blue-500/10"
							/>
						) : null}
					</View>

					{pageId ? (
						<PagePresence
							key={pageId}
							url={presenceUrl}
							onPublished={() => void page.refetch()}
						/>
					) : null}

					{commentMode && !selection ? (
						<View
							pointerEvents="none"
							className="absolute inset-x-0 bottom-0 items-center pb-8"
						>
							<View className="bg-popover border-border rounded-full border px-3 py-1.5 shadow-md">
								<Text className="text-muted-foreground text-xs">
									{t({ message: "Tap anything on the page to comment on it" })}
								</Text>
							</View>
						</View>
					) : null}
				</View>
			) : null}

			{frameFailed ? (
				<View className="absolute inset-0 items-center justify-center px-8">
					<Text className="text-center font-medium">
						{t({ message: "This page could not be loaded" })}
					</Text>
					<Text className="text-muted-foreground mt-1 text-center text-sm">
						{t({
							message: "Check your connection, or try opening it again.",
						})}
					</Text>
					<PressableScale
						className="bg-primary mt-4 items-center rounded-xl px-5 py-2.5"
						onPress={() => void retryFrame()}
					>
						<Text className="text-primary-foreground font-semibold text-[15px]">
							{t({ message: "Try again" })}
						</Text>
					</PressableScale>
				</View>
			) : null}

			{pageError || offline || frameFailed || loaded ? null : (
				<View className="absolute inset-0 items-center justify-center">
					<Spinner className="size-5" />
				</View>
			)}
		</View>
	);
}
