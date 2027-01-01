import { Trans, useLingui } from "@lingui/react/macro";
import {
	attachmentDisplayName,
	messageCopyText,
	parseAttachmentTags,
	readBookkeeping,
	userMessageText,
} from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import * as Haptics from "expo-haptics";
import { CircleAlert, Pencil, Zap } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { ToolCallRow } from "@/components/ai-elements/tool-call-row";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { SystemLine } from "../../../SystemLine";
import { copyMessage } from "../../utils/copyMessage";
import { CopyMessageButton } from "../CopyMessageButton";
import { AttachmentFileCard } from "./components/AttachmentFileCard";
import { AttachmentThumbnail } from "./components/AttachmentThumbnail";
import { AutomationName } from "./components/AutomationName";
import { LinkedText } from "./components/LinkedText";
import { MessageHoldArea } from "./components/MessageHoldArea";
import { OutgoingBubble } from "./components/OutgoingBubble";
import { PastedTextCard } from "./components/PastedTextCard";
import { useSelectText } from "./hooks/useSelectText";
import { menuOnLongPress } from "./utils/menuOnLongPress";

/** What the composer's native viewer can decode; UIImage has no SVG. */
function isViewableImage(mimeType: string): boolean {
	return mimeType.startsWith("image/") && mimeType !== "image/svg+xml";
}

interface UserMessageBubbleProps {
	content: UserContent[];
	sessionId?: string | undefined;
	harness: string | undefined;
	hostUrl?: string;
	/** The message is open in the composer. */
	editing?: boolean;
	/** Absent where the message cannot be edited. */
	onEdit?: () => void;
	pending?: {
		failed: boolean;
		onRetry: () => void;
		onDiscard: () => void;
	};
}

export function UserMessageBubble({
	content,
	sessionId,
	harness,
	hostUrl,
	editing = false,
	onEdit,
	pending,
}: UserMessageBubbleProps) {
	const { t } = useLingui();
	const selectText = useSelectText();
	const failed = pending?.failed === true;
	useFailureHaptic(failed);
	const raw = userMessageText({ content });
	const note = pending ? null : readBookkeeping(harness, raw);
	if (note) return <SystemLine>{note.label}</SystemLine>;

	const {
		text,
		automation,
		quotes,
		attachments: tags,
		pastedTexts: pastes,
	} = parseAttachmentTags(raw);
	const attachments = [
		...content.flatMap((part) =>
			part.type === "attachment" && (part.fileId || part.attachmentId)
				? [
						{
							key: part.fileId ?? part.attachmentId ?? part.name,
							source: { fileId: part.fileId, attachmentId: part.attachmentId },
							name: part.name,
							mimeType: part.mimeType,
						},
					]
				: [],
		),
		...tags.map((tag) => ({
			key: tag.path,
			source: {},
			name: attachmentDisplayName(tag),
			mimeType: "",
		})),
	];
	const wide = attachments.length > 0 || pastes.length > 0;
	const copyText = pending
		? ""
		: messageCopyText({ quotes, text, pastedTexts: pastes });
	const holdable = menuOnLongPress && copyText.length > 0;
	const actions = copyText
		? [
				{
					label: t({ message: "Copy message" }),
					onPress: () => copyMessage(copyText),
				},
				...(onEdit
					? [{ label: t({ message: "Edit message" }), onPress: onEdit }]
					: []),
				...(selectText
					? [
							{
								label: t({ message: "Select text" }),
								onPress: () => selectText(copyText),
							},
						]
					: []),
			]
		: [];
	return (
		<View className="items-end gap-1">
			{automation ? (
				<ToolCallRow
					className="w-[82%]"
					icon={Zap}
					title={
						<Text
							className="min-w-0 shrink text-muted-foreground text-sm"
							numberOfLines={1}
						>
							{automation.id && sessionId ? (
								<AutomationName id={automation.id} sessionId={sessionId} />
							) : (
								<Trans>Automation</Trans>
							)}
						</Text>
					}
				>
					<ScrollView
						className="max-h-80"
						contentContainerClassName="py-1 pl-3"
						nestedScrollEnabled
					>
						<Text
							className="font-mono text-muted-foreground text-xs"
							selectable
						>
							{automation.prefix.trimEnd()}
						</Text>
					</ScrollView>
				</ToolCallRow>
			) : null}
			{quotes.map((quote, index) => (
				<View
					key={`${index}:${quote}`}
					className="max-w-[82%] border-l-2 border-muted-foreground/50 pl-3"
				>
					<Text className="text-muted-foreground text-sm" selectable>
						{quote}
					</Text>
				</View>
			))}
			<MessageHoldArea
				actions={actions}
				className="flex-row items-center justify-end gap-2"
			>
				{failed ? (
					<Animated.View
						accessibilityElementsHidden
						entering={STATUS_IN}
						exiting={STATUS_OUT}
						importantForAccessibility="no-hide-descendants"
					>
						<Pressable
							className="active:opacity-60"
							hitSlop={8}
							onPress={pending?.onRetry}
						>
							<Icon as={CircleAlert} className="text-destructive size-5" />
						</Pressable>
					</Animated.View>
				) : null}
				<OutgoingBubble
					className={wide ? "w-[82%] gap-2 px-[13px] pt-[11px]" : undefined}
					dimmed={pending !== undefined}
					highlighted={editing}
				>
					{attachments.length > 0 ? (
						<ScrollView
							contentContainerClassName="gap-2"
							horizontal
							showsHorizontalScrollIndicator={false}
						>
							{attachments.map((attachment) =>
								isViewableImage(attachment.mimeType) ? (
									<AttachmentThumbnail
										hostUrl={hostUrl}
										key={attachment.key}
										mediaType={attachment.mimeType}
										name={attachment.name}
										source={attachment.source}
									/>
								) : (
									<AttachmentFileCard
										hostUrl={hostUrl}
										key={attachment.key}
										mediaType={attachment.mimeType}
										name={attachment.name}
										source={attachment.source}
									/>
								),
							)}
						</ScrollView>
					) : null}
					{pastes.map((paste, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: pastes have no identity beyond their order
						<PastedTextCard key={index} text={paste} />
					))}
					{text ? (
						<LinkedText
							className="text-foreground text-[17px] leading-[24px]"
							selectable={!holdable}
						>
							{text}
						</LinkedText>
					) : null}
				</OutgoingBubble>
			</MessageHoldArea>
			{!menuOnLongPress && copyText ? (
				<View className="-mr-1.5 flex-row items-center">
					<CopyMessageButton text={copyText} />
					{onEdit ? (
						<Pressable
							accessibilityLabel={t({ message: "Edit message" })}
							accessibilityRole="button"
							className="web:hover:bg-white/10 size-8 items-center justify-center rounded-lg active:bg-white/10"
							onPress={onEdit}
						>
							<Icon as={Pencil} className="text-muted-foreground size-5" />
						</Pressable>
					) : null}
				</View>
			) : null}
			{pending ? (
				<Animated.View exiting={STATUS_OUT}>
					<Animated.View
						className="flex-row items-center justify-end gap-3 pr-1"
						entering={STATUS_IN}
						key={failed ? "failed" : "sending"}
					>
						{failed ? (
							<>
								<Text className="text-destructive text-[11px] font-medium">
									<Trans>Not sent</Trans>
								</Text>
								<Pressable
									accessibilityRole="button"
									className="active:opacity-60"
									hitSlop={8}
									onPress={pending.onRetry}
								>
									<Text className="text-foreground text-[11px] font-semibold">
										<Trans>Retry</Trans>
									</Text>
								</Pressable>
								<Pressable
									accessibilityRole="button"
									className="active:opacity-60"
									hitSlop={8}
									onPress={pending.onDiscard}
								>
									<Text className="text-muted-foreground text-[11px]">
										<Trans>Discard</Trans>
									</Text>
								</Pressable>
							</>
						) : (
							<Text className="text-muted-foreground text-[11px]">
								<Trans>Sending…</Trans>
							</Text>
						)}
					</Animated.View>
				</Animated.View>
			) : null}
		</View>
	);
}

const STATUS_IN = FadeIn.duration(160);
const STATUS_OUT = FadeOut.duration(140);

function useFailureHaptic(failed: boolean) {
	const wasFailed = useRef(failed);
	useEffect(() => {
		if (failed && !wasFailed.current) {
			void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
		}
		wasFailed.current = failed;
	}, [failed]);
}
