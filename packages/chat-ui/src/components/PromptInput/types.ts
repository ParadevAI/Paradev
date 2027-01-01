import type { SerializedEditorState } from "lexical";
import type { ReactNode, Ref } from "react";

export type ComposerChip = {
	label: string;
	serialized: string;
	brandColor?: string;
	// Icon as a URL string so chips stay serializable data.
	iconUrl?: string;
	description?: string;
	data?: unknown;
};

export type ComposerActionContext = {
	insertChip(chip: ComposerChip): void;
	attachFiles(): void;
	openPanel(panel: ComposerPanelContent): void;
	query: string;
};

export type ComposerPanelControls = {
	close(): void;
};

export type ComposerPanelContent = {
	title: string;
	render: (controls: ComposerPanelControls) => ReactNode;
	// Drawn without the titled frame and closed by a press outside the
	// composer; the content owns its keyboard, including Escape.
	bare?: boolean;
};

export type ComposerMentionEntry = {
	id: string;
	label: string;
	description?: string;
	icon?: ReactNode;
	keywords?: string[];
	// Drawn in place of icon, label and description; label still drives matching.
	row?: ReactNode;
	// When set, selecting rewrites the query to this value and keeps the menu
	// open (directory drilling); select() is not called.
	completionQuery?: string;
	opensSubmenu?: boolean;
	select(ctx: ComposerActionContext): void | Promise<void>;
};

export type ComposerMentionBrowse = {
	label: string;
	placeholder: string;
};

export type ComposerMentionSource =
	| {
			kind: "static";
			load(
				signal: AbortSignal,
			): ComposerMentionEntry[] | Promise<ComposerMentionEntry[]>;
	  }
	| {
			kind: "search";
			search(
				query: string,
				signal: AbortSignal,
			): Promise<ComposerMentionEntry[]>;
			emptyState: string;
			loadingState?: string;
	  };

export type ComposerMentionProvider = {
	id: string;
	title: string;
	priority: number;
	// The character that opens this provider's menu; "@" when unset.
	trigger?: string;
	icon?: ReactNode;
	browse?: ComposerMentionBrowse;
	source: ComposerMentionSource;
};

export type PromptInputCommand = {
	id: string;
	title: string;
	hint?: string;
	description?: string;
	icon?: ReactNode;
	rightIcon?: ReactNode;
	group?: string;
	searchAliases?: string[];
	// Tab inserts this chip in place of the typed command instead of selecting.
	completion?: ComposerChip;
	// Offered mid-sentence too, not only when the command starts the message.
	inline?: boolean;
	onSelect(ctx: ComposerActionContext): void | Promise<void>;
};

export type PromptInputAttachment = {
	id: string;
	file: File;
	// Object URL for image attachments; owned and revoked by the composer.
	previewUrl?: string;
	pastedText?: string;
	sourcePath?: string;
};

export type PromptInputLocalFiles = {
	pathOf(file: File): string | undefined;
	reveal(path: string): void;
};

/**
 * `text` is markdown. The composer saves itself as one `editor` segment: its
 * Lexical state, and the markdown the agent would receive.
 */
export type ComposerDraftSegment =
	| { type: "text"; text: string }
	| { type: "chip"; chip: ComposerChip }
	| { type: "editor"; state: SerializedEditorState; text: string };

export type ComposerDraft = {
	segments: ComposerDraftSegment[];
	attachments: PromptInputAttachment[];
	quotes?: string[];
	usedDictation?: boolean;
};

export type PromptInputSubmitPayload = {
	text: string;
	files: File[];
	mentions: ComposerChip[];
	quotes: string[];
	steer: boolean;
	draft: ComposerDraft;
};

export type PromptInputDictationError = {
	message: string;
	canRetry: boolean;
};

export type PromptInputDictation = {
	// Reject with a DictationError to choose the message and whether retry
	// is offered; any other rejection is retryable. The signal aborts when
	// the user cancels or the composer unmounts.
	transcribe(
		audio: Blob,
		options: { signal: AbortSignal },
	): Promise<string> | string;
	// Surfaced for app-owned toasts; retryable failures also keep the
	// recording and show retry controls in the composer row.
	onError?(error: PromptInputDictationError): void;
	// Recording stops and transcribes on its own at this length.
	maxSeconds?: number;
	audioBitsPerSecond?: number;
};

export type PromptInputHandle = {
	isEmpty(): boolean;
	addFiles(files: File[]): void;
	restoreDraft(draft: ComposerDraft): void;
	/** Removes the typed text and chips; attachments and quotes stay. */
	clearText(): void;
	insertChip(chip: ComposerChip): void;
	/** Adds a quote card and focuses the prompt; a quote already there is kept once. */
	addQuote(text: string): void;
	openFileDialog(): void;
	openPanel(panel: ComposerPanelContent): void;
	focus(): void;
	recallPreviousPrompt(): void;
	blur(): void;
};

/**
 * `stacked` puts the toolbar on a row under the text; `inline` is a single
 * pill with the attach button and send controls beside the text, and the
 * toolbar slots are not rendered; `field` is a form field styled like
 * `Input`, with no send button and no toolbar slots: Enter adds a line and
 * ⌘↩ submits.
 */
export type PromptInputLayout = "stacked" | "inline" | "field";

export type PromptInputProps = {
	ref?: Ref<PromptInputHandle>;
	placeholder?: string;
	layout?: PromptInputLayout;
	mentionProviders: ComposerMentionProvider[];
	commands: PromptInputCommand[];
	// "background": a turn runs but offers no Stop.
	status?: "ready" | "streaming" | "background";
	// Enables the mic button; the app owns speech-to-text.
	dictation?: PromptInputDictation;
	/** Enables Send while recording. A changed destination leaves the transcript in the draft. */
	dictationSendTarget?: string;
	toolbar?: ReactNode;
	toolbarEnd?: ReactNode;
	draft?: ComposerDraft;
	onDraftChange?: (draft: ComposerDraft) => void;
	/** Returning `false` keeps the draft in the editor. */
	onSubmit?: (
		payload: PromptInputSubmitPayload,
	) => false | void | Promise<void>;
	onStop?: () => void;
	stopOnEscape?: boolean;
	/** Enter steers the running turn and ⌘↩ queues. Off, the two swap. */
	steerByDefault?: boolean;
	/** The running turn takes no steer now, so Enter and ⌘↩ both queue. */
	queueOnly?: boolean;
	/** ⌘↩ with nothing typed. */
	onEmptyModifierSubmit?: () => void;
	allowEmptySubmit?: boolean;
	disabled?: boolean;
	pending?: boolean;
	/** Attached files still uploading: each shows a spinner, and send waits until they finish. */
	uploading?: ReadonlySet<File>;
	autoFocus?: boolean;
	/** The clicked pill, and every pending attachment in order. */
	onAttachmentClick?: (
		attachment: PromptInputAttachment,
		attachments: readonly PromptInputAttachment[],
	) => void;
	/** A chip for pasted plain text, such as a link; null keeps the text. */
	chipForPaste?: (text: string) => ComposerChip | null;
	/**
	 * Wraps a chip as the composer draws it, for example in a hover card.
	 * `rendered` is the chip without its tooltip; null keeps the plain chip.
	 */
	renderChip?: (chip: ComposerChip, rendered: ReactNode) => ReactNode | null;
	localFiles?: PromptInputLocalFiles;
	history?: string[];
	className?: string;
};
