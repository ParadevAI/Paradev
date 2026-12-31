import { useLingui } from "@lingui/react/macro";
import { Image } from "expo-image";
import {
	ArrowUp,
	Check,
	ChevronDown,
	ClipboardPaste,
	Mic,
	Plus,
	Square,
} from "lucide-react-native";
import {
	forwardRef,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import {
	ActivityIndicator,
	Animated,
	Keyboard,
	Pressable,
	StyleSheet,
	Text,
	TextInput,
	type TextInputInstance,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type {
	ComposerAttachment,
	ComposerComponent,
	ComposerHandle,
	ComposerMenuOption,
	ComposerProps,
	PresentImage,
} from "./Composer.types";
import { ComposerAttachmentTray } from "./components/ComposerAttachmentTray";
import { ComposerDictationPill } from "./components/ComposerDictationPill";
import { ComposerEditBar } from "./components/ComposerEditBar";
import {
	ComposerImageViewer,
	showImage,
} from "./components/ComposerImageViewer";
import { ComposerModeMenu } from "./components/ComposerModeMenu";
import { ComposerQuickKeys } from "./components/ComposerQuickKeys";
import { ComposerSessionTabs } from "./components/ComposerSessionTabs";
import { ComposerSlashSuggestions } from "./components/ComposerSlashSuggestions";
import { COMPOSER_COLORS, COMPOSER_METRICS } from "./constants";
import { useAttachmentPaste } from "./hooks/useAttachmentPaste";
import { useDictation } from "./hooks/useDictation";
import { useSwipeToDismiss } from "./hooks/useSwipeToDismiss";
import { clusterColumn } from "./utils/clusterColumn";
import { composerKeyHandler } from "./utils/composerKeyHandler";
import { editorHeightBounds } from "./utils/editorHeightBounds";
import { joinDraft } from "./utils/joinDraft";
import {
	committedSlashDraft,
	slashSuggestions,
} from "./utils/slashSuggestions";

export { fileThumbnail } from "./utils/fileThumbnail";

export const presentImage: PresentImage = async (uri) => {
	showImage(uri);
};

export const Composer: ComposerComponent = forwardRef<
	ComposerHandle,
	ComposerProps
>(function Composer(
	{
		placeholder = "",
		initialDraft = "",
		edit,
		backdrop = "dim",
		attachments = [],
		selectedModel,
		launchOptions,
		modeOptions,
		selectedModeId,
		canStop = false,
		headerChips,
		quickKeys,
		quickKeysAction,
		slashCommands,
		sessionTabs,
		sessionTabLabels,
		showAttachments = true,
		autocapitalization = "sentences",
		compactEditor = false,
		isSending = false,
		onSubmit,
		onEditChange,
		onEditSubmit,
		onEditCancel,
		onAttachmentsPress,
		onDictationError,
		onModelPress,
		onLaunchOptionPress,
		onModeSelect,
		onStop,
		onChipPress,
		onQuickKeyPress,
		onSessionTabPress,
		onSessionTabClose,
		onSessionTabRename,
		onSessionTabCopyId,
		onNewSessionPress,
		onAllSessionsPress,
		onQuickKeysActionPress,
		onHeightChange,
		onPaste,
		onDraftChange,
		onRemoveAttachment,
		onAttachmentPress,
		onExpandedChange,
	},
	ref,
) {
	const { t } = useLingui();
	const inputRef = useRef<TextInputInstance>(null);
	const [draft, setDraftState] = useState(initialDraft);
	const [editing, setEditing] = useState({
		id: edit?.id,
		text: edit?.text ?? "",
	});
	if (editing.id !== edit?.id)
		setEditing({ id: edit?.id, text: edit?.text ?? "" });
	const [expanded, setExpanded] = useState(false);
	// Android keeps focus when Back lowers the keyboard; iOS collapses there.
	const keyboardHeight = useKeyboardHeight(() => inputRef.current?.blur());
	const insets = useSafeAreaInsets();
	const [anchorHeight, setAnchorHeight] = useState<number | null>(null);
	const [stackHeight, setStackHeight] = useState<number | null>(null);
	const [inputHeight, setInputHeight] = useState<number | null>(null);

	const setDraft = (text: string) => {
		setDraftState(text);
		onDraftChange?.(text);
	};

	const draftRef = useRef(draft);
	draftRef.current = draft;

	const dictation = useDictation({
		getDraft: () => draftRef.current,
		setDraft,
		onError: onDictationError,
	});
	const isDictating = !edit && dictation.state !== "idle";
	const stopDictation = useRef(dictation.stop);
	stopDictation.current = dictation.stop;
	const editId = edit?.id;
	useEffect(() => {
		if (editId) stopDictation.current();
	}, [editId]);
	const typeText = (text: string) => {
		if (edit) {
			setEditing({ id: edit.id, text });
			onEditChange?.(edit.id, text);
			return;
		}
		dictation.rebase(text);
		setDraft(text);
	};
	const attachmentPaste = useAttachmentPaste({
		input: inputRef,
		active: expanded && showAttachments,
		onPaste,
	});
	const swipe = useSwipeToDismiss(() => inputRef.current?.blur());

	useImperativeHandle(ref, () => ({
		clear: () => setDraft(""),
		appendDraft: (text) => setDraft(joinDraft(draftRef.current, text)),
		focus: () => inputRef.current?.focus(),
		blur: () => inputRef.current?.blur(),
	}));

	const onExpandedChangeRef = useRef(onExpandedChange);
	onExpandedChangeRef.current = onExpandedChange;
	const reportedExpanded = useRef(false);
	useEffect(() => {
		if (reportedExpanded.current === expanded) return;
		reportedExpanded.current = expanded;
		onExpandedChangeRef.current?.(expanded);
	}, [expanded]);

	const text = edit ? editing.text : draft;
	const hasDraft = text.trim().length > 0;
	const hasContent = hasDraft || attachments.length > 0;
	const isUploading = attachments.some(
		(item) => item.progress !== undefined && !item.failed,
	);
	const isBusy = isSending || isUploading;
	const submit = () => {
		if (!hasContent || isSending || isUploading) return;
		if (edit) onEditSubmit?.(text);
		else onSubmit?.(text);
	};
	const onKeyPress = composerKeyHandler({
		onSubmit: submit,
		onDismiss: () => inputRef.current?.blur(),
	});

	const openAttachment = (attachment: ComposerAttachment) => {
		if (attachment.kind === "image") showImage(attachment.uri);
		else onAttachmentPress?.(attachment.id);
	};

	const suggestions =
		expanded && slashCommands && !edit
			? slashSuggestions(draft, slashCommands)
			: null;

	const editorLines = compactEditor
		? COMPOSER_METRICS.compactEditorLines
		: COMPOSER_METRICS.editorLines;
	// React Native reports the keyboard without the navigation bar under it.
	const lift = keyboardHeight + insets.bottom;
	const editorRoom =
		expanded &&
		anchorHeight !== null &&
		stackHeight !== null &&
		inputHeight !== null
			? anchorHeight - lift - COMPOSER_METRICS.gap - (stackHeight - inputHeight)
			: null;
	const editorHeight = editorHeightBounds({
		lineHeight: COMPOSER_METRICS.lineHeight,
		minLines: editorLines,
		maxLines: COMPOSER_METRICS.maxEditorLines,
		room: editorRoom,
	});

	return (
		<View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
			{expanded && backdrop === "dim" ? (
				<Pressable
					accessible={false}
					onPress={() => inputRef.current?.blur()}
					style={[StyleSheet.absoluteFill, styles.scrim]}
				/>
			) : null}
			<View
				pointerEvents="box-none"
				onLayout={(event) => setAnchorHeight(event.nativeEvent.layout.height)}
				style={[styles.anchor, { paddingBottom: lift }]}
			>
				{suggestions ? (
					<View style={[styles.suggestions, clusterColumn]}>
						<ComposerSlashSuggestions
							commands={suggestions}
							onSelect={(command) => setDraft(committedSlashDraft(command))}
						/>
					</View>
				) : null}
				<View
					pointerEvents="box-none"
					onLayout={(event) => {
						setStackHeight(event.nativeEvent.layout.height);
						onHeightChange?.(event.nativeEvent.layout.height);
					}}
					style={[styles.stack, clusterColumn]}
				>
					{sessionTabs && sessionTabs.length > 0 ? (
						<ComposerSessionTabs
							tabs={sessionTabs}
							labels={sessionTabLabels}
							onSelect={(id) => onSessionTabPress?.(id)}
							onClose={(id) => onSessionTabClose?.(id)}
							onRename={(id) => onSessionTabRename?.(id)}
							onCopyId={(id) => onSessionTabCopyId?.(id)}
							onNewSession={() => onNewSessionPress?.()}
							onAllSessions={() => onAllSessionsPress?.()}
						/>
					) : null}
					{(quickKeys && quickKeys.length > 0) || quickKeysAction ? (
						<ComposerQuickKeys
							keys={quickKeys ?? []}
							action={quickKeysAction}
							onPress={(id) => onQuickKeyPress?.(id)}
							onAction={() => onQuickKeysActionPress?.()}
						/>
					) : null}
					<Animated.View
						style={[styles.card, { transform: [{ translateY: swipe.offset }] }]}
					>
						{expanded ? (
							<View
								accessibilityRole="button"
								accessibilityLabel={t({ message: "Dismiss" })}
								onAccessibilityTap={() => inputRef.current?.blur()}
								{...swipe.panHandlers}
								style={styles.grabberArea}
							>
								<View style={styles.grabber} />
							</View>
						) : null}
						{edit ? (
							<ComposerEditBar
								edit={edit}
								disabled={isSending}
								onCancel={onEditCancel}
							/>
						) : null}
						{expanded && headerChips && headerChips.length > 0 ? (
							<View style={styles.chips}>
								{headerChips.map((chip) => (
									<MenuButton
										key={chip.id}
										plain
										option={chip}
										onPress={() => onChipPress?.(chip.id)}
									/>
								))}
							</View>
						) : null}
						{expanded && attachments.length > 0 ? (
							<ComposerAttachmentTray
								attachments={attachments}
								onPress={openAttachment}
								onRemove={(id) => onRemoveAttachment?.(id)}
							/>
						) : null}
						<View
							// Flattening this wrapper in one state and not the other
							// re-parents the field, and Android drops focus from it.
							collapsable={false}
							pointerEvents={expanded ? "auto" : "none"}
							style={expanded ? styles.editor : styles.collapsedField}
						>
							<TextInput
								ref={inputRef}
								value={text}
								onChangeText={typeText}
								onFocus={() => setExpanded(true)}
								onBlur={() => setExpanded(false)}
								onKeyPress={onKeyPress}
								onLayout={(event) =>
									setInputHeight(event.nativeEvent.layout.height)
								}
								placeholder={placeholder}
								placeholderTextColor={COMPOSER_COLORS.muted}
								autoCapitalize={
									autocapitalization === "never" ? "none" : "sentences"
								}
								autoCorrect={autocapitalization !== "never"}
								multiline
								textAlignVertical="top"
								style={[styles.input, editorHeight]}
							/>
						</View>
						<View style={styles.row}>
							{showAttachments ? (
								<RoundButton
									label={t({ message: "Add attachment" })}
									onPress={onAttachmentsPress}
								>
									<Plus color={COMPOSER_COLORS.foreground} size={20} />
								</RoundButton>
							) : null}
							{expanded && attachmentPaste.canPaste ? (
								<RoundButton
									label={t({ message: "Paste attachment" })}
									onPress={attachmentPaste.paste}
								>
									<ClipboardPaste
										color={COMPOSER_COLORS.foreground}
										size={18}
									/>
								</RoundButton>
							) : null}
							{modeOptions && modeOptions.length > 0 ? (
								<ComposerModeMenu
									options={modeOptions}
									selectedId={selectedModeId}
									onSelect={onModeSelect}
								/>
							) : null}
							{expanded ? (
								<View style={styles.pickers}>
									{selectedModel ? (
										<MenuButton option={selectedModel} onPress={onModelPress} />
									) : null}
									{launchOptions?.map((option) => (
										<MenuButton
											key={option.id}
											option={option}
											onPress={() => onLaunchOptionPress?.(option.id)}
										/>
									))}
								</View>
							) : (
								<Pressable
									accessibilityRole="button"
									onPress={() => inputRef.current?.focus()}
									style={styles.collapsedText}
								>
									<CollapsedThumbs attachments={attachments} />
									<Text
										numberOfLines={1}
										style={[
											styles.collapsedLabel,
											!hasDraft && { color: COMPOSER_COLORS.muted },
										]}
									>
										{hasDraft ? text.trim() : placeholder}
									</Text>
								</Pressable>
							)}
							{dictation.available &&
							!isBusy &&
							(!edit || dictation.state !== "idle") ? (
								dictation.state === "recording" ? (
									<ComposerDictationPill
										level={dictation.level}
										stopLabel={t({ message: "Stop dictation" })}
										onStop={dictation.stop}
									/>
								) : dictation.state === "starting" ? (
									<View style={styles.round}>
										<ActivityIndicator color={COMPOSER_COLORS.muted} />
									</View>
								) : (
									<RoundButton
										label={t({ message: "Dictate" })}
										onPress={() => void dictation.start()}
									>
										<Mic color={COMPOSER_COLORS.foreground} size={20} />
									</RoundButton>
								)
							) : null}
							{isDictating ? null : isSending ? (
								<View style={styles.round}>
									<ActivityIndicator color={COMPOSER_COLORS.muted} />
								</View>
							) : edit ? (
								<RoundButton
									filled
									disabled={!hasDraft}
									label={edit.saveLabel}
									onPress={submit}
								>
									<Check
										color={COMPOSER_COLORS.card}
										size={20}
										strokeWidth={2.5}
									/>
								</RoundButton>
							) : hasContent ? (
								<RoundButton
									filled
									disabled={isUploading}
									label={t({ message: "Send" })}
									onPress={submit}
								>
									<ArrowUp
										color={COMPOSER_COLORS.card}
										size={20}
										strokeWidth={2.5}
									/>
								</RoundButton>
							) : canStop ? (
								<RoundButton
									filled
									label={t({ message: "Stop" })}
									onPress={onStop}
								>
									<Square
										color={COMPOSER_COLORS.card}
										fill={COMPOSER_COLORS.card}
										size={14}
									/>
								</RoundButton>
							) : null}
						</View>
					</Animated.View>
				</View>
			</View>
			<ComposerImageViewer />
		</View>
	);
});

function useKeyboardHeight(onHide: () => void) {
	const onHideRef = useRef(onHide);
	onHideRef.current = onHide;
	const [height, setHeight] = useState(0);
	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", (event) =>
			setHeight(event.endCoordinates.height),
		);
		const hide = Keyboard.addListener("keyboardDidHide", () => {
			setHeight(0);
			onHideRef.current();
		});
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);
	return height;
}

function RoundButton({
	children,
	label,
	filled = false,
	disabled = false,
	onPress,
}: {
	children: React.ReactNode;
	label: string;
	filled?: boolean;
	disabled?: boolean;
	onPress?: () => void;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			disabled={disabled}
			hitSlop={4}
			onPress={onPress}
			className="web:hover:opacity-80"
			style={({ pressed }) => [
				styles.round,
				filled && styles.roundFilled,
				(pressed || disabled) && styles.pressed,
			]}
		>
			{children}
		</Pressable>
	);
}

function MenuButton({
	option,
	plain = false,
	onPress,
}: {
	option: ComposerMenuOption;
	/** No fill: a header chip, which sits on the card itself. */
	plain?: boolean;
	onPress?: () => void;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			onPress={onPress}
			style={({ pressed }) => [
				styles.menuButton,
				plain && styles.menuButtonPlain,
				pressed && styles.pressed,
			]}
		>
			{option.iconUri ? (
				<Image source={{ uri: option.iconUri }} style={styles.menuIcon} />
			) : option.avatar ? (
				<View style={[styles.menuIcon, styles.avatar]}>
					<Text style={styles.avatarLetter}>
						{option.label.charAt(0).toUpperCase()}
					</Text>
				</View>
			) : null}
			<Text
				numberOfLines={1}
				style={[styles.menuLabel, option.muted && styles.menuLabelMuted]}
			>
				{option.label}
			</Text>
			<ChevronDown color={COMPOSER_COLORS.muted} size={14} />
		</Pressable>
	);
}

function CollapsedThumbs({
	attachments,
}: {
	attachments: ComposerAttachment[];
}) {
	const first = attachments[0];
	if (!first) return null;
	return (
		<View style={styles.miniThumbs}>
			{first.kind === "image" ? (
				<Image source={{ uri: first.uri }} style={styles.miniThumb} />
			) : (
				<View style={[styles.miniThumb, styles.miniFile]} />
			)}
			{attachments.length > 1 ? (
				<Text style={styles.more}>+{attachments.length - 1}</Text>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	scrim: { backgroundColor: COMPOSER_COLORS.scrim },
	anchor: {
		flex: 1,
		justifyContent: "flex-end",
		paddingTop: COMPOSER_METRICS.gap,
	},
	suggestions: {
		flexShrink: 1,
		paddingHorizontal: COMPOSER_METRICS.edgeInset,
	},
	stack: {
		paddingHorizontal: COMPOSER_METRICS.edgeInset,
		paddingTop: COMPOSER_METRICS.gap,
		paddingBottom: COMPOSER_METRICS.gap,
		gap: COMPOSER_METRICS.gap,
	},
	chips: {
		flexDirection: "row",
		flexWrap: "wrap",
		paddingHorizontal: COMPOSER_METRICS.edgeInset - 2,
		paddingTop: 10,
	},
	card: {
		backgroundColor: COMPOSER_COLORS.card,
		borderColor: COMPOSER_COLORS.border,
		borderWidth: StyleSheet.hairlineWidth,
		borderRadius: 26,
		overflow: "hidden",
	},
	grabberArea: { alignItems: "center", paddingTop: 8, paddingBottom: 2 },
	grabber: {
		width: 36,
		height: 4,
		borderRadius: 2,
		backgroundColor: COMPOSER_COLORS.border,
	},
	editor: { paddingHorizontal: COMPOSER_METRICS.edgeInset + 4, paddingTop: 12 },
	collapsedField: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		opacity: 0,
	},
	input: {
		color: COMPOSER_COLORS.foreground,
		fontSize: 16,
		lineHeight: COMPOSER_METRICS.lineHeight,
		padding: 0,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: COMPOSER_METRICS.gap,
		padding: 6,
	},
	pickers: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
		overflow: "hidden",
	},
	collapsedText: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		gap: COMPOSER_METRICS.gap,
		minHeight: COMPOSER_METRICS.controlSize,
		paddingLeft: 4,
	},
	collapsedLabel: { flex: 1, color: COMPOSER_COLORS.foreground, fontSize: 16 },
	round: {
		width: COMPOSER_METRICS.controlSize,
		height: COMPOSER_METRICS.controlSize,
		borderRadius: COMPOSER_METRICS.controlSize / 2,
		backgroundColor: COMPOSER_COLORS.control,
		alignItems: "center",
		justifyContent: "center",
	},
	roundFilled: { backgroundColor: COMPOSER_COLORS.foreground },
	pressed: { opacity: 0.5 },
	menuButton: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		maxWidth: 200,
		paddingHorizontal: 10,
		height: 32,
		borderRadius: 16,
		backgroundColor: COMPOSER_COLORS.control,
	},
	menuButtonPlain: { backgroundColor: "transparent", paddingHorizontal: 6 },
	menuIcon: { width: 16, height: 16, borderRadius: 4 },
	avatar: {
		backgroundColor: COMPOSER_COLORS.border,
		alignItems: "center",
		justifyContent: "center",
	},
	avatarLetter: {
		color: COMPOSER_COLORS.foreground,
		fontSize: 10,
		fontWeight: "600",
	},
	menuLabel: { flexShrink: 1, color: COMPOSER_COLORS.foreground, fontSize: 14 },
	menuLabelMuted: { color: COMPOSER_COLORS.muted },
	miniThumbs: { flexDirection: "row", alignItems: "center", gap: 4 },
	miniThumb: {
		width: COMPOSER_METRICS.miniThumbSize,
		height: COMPOSER_METRICS.miniThumbSize,
		borderRadius: 6,
	},
	miniFile: { backgroundColor: COMPOSER_COLORS.control },
	more: { color: COMPOSER_COLORS.muted, fontSize: 13 },
});
