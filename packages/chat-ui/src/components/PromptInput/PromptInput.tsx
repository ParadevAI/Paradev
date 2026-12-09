"use client";

import {
	type InitialConfigType,
	LexicalComposer as LexicalRoot,
} from "@lexical/react/LexicalComposer";
import { i18n } from "@superset/i18n";
import { useState } from "react";
import { ComposerBody } from "./components/ComposerBody";
import { COMPOSER_NODES } from "./constants";
import { ChipRenderProvider } from "./providers/ChipRenderProvider";
import { COMPOSER_THEME } from "./theme";
import type { PromptInputProps } from "./types";
import "./prompt-input.css";
import { msg } from "@lingui/core/macro";

export type {
	ComposerActionContext,
	ComposerChip,
	ComposerDraft,
	ComposerDraftSegment,
	ComposerMentionBrowse,
	ComposerMentionEntry,
	ComposerMentionProvider,
	ComposerMentionSource,
	ComposerPanelContent,
	ComposerPanelControls,
	PromptInputAttachment,
	PromptInputCommand,
	PromptInputDictation,
	PromptInputDictationError,
	PromptInputHandle,
	PromptInputLocalFiles,
	PromptInputProps,
	PromptInputSubmitPayload,
} from "./types";

export function PromptInput({
	ref,
	placeholder = i18n._(
		msg({
			message: "Do anything",
		}),
	),
	suggestion,
	onSuggestionAccept,
	onSuggestionDismiss,
	layout = "stacked",
	mentionProviders,
	commands,
	dictation,
	status = "ready",
	toolbar,
	toolbarEnd,
	draft,
	onDraftChange,
	onSubmit,
	onStop,
	stopOnEscape = true,
	steerByDefault = false,
	onEmptyModifierSubmit,
	allowEmptySubmit = false,
	disabled = false,
	pending = false,
	uploading,
	autoFocus = false,
	onAttachmentClick,
	chipForPaste,
	renderChip,
	localFiles,
	history,
	className,
}: PromptInputProps) {
	const [initialConfig] = useState<InitialConfigType>(() => ({
		namespace: "prompt-input",
		nodes: COMPOSER_NODES,
		theme: COMPOSER_THEME,
		onError: (error: Error) => {
			throw error;
		},
	}));

	return (
		<div className={className}>
			<LexicalRoot initialConfig={initialConfig}>
				<ChipRenderProvider renderChip={renderChip}>
					<ComposerBody
						ref={ref}
						placeholder={placeholder}
						suggestion={suggestion}
						onSuggestionAccept={onSuggestionAccept}
						onSuggestionDismiss={onSuggestionDismiss}
						layout={layout}
						mentionProviders={mentionProviders}
						commands={commands}
						dictation={dictation}
						status={status}
						toolbar={toolbar}
						toolbarEnd={toolbarEnd}
						draft={draft}
						onDraftChange={onDraftChange}
						onSubmit={onSubmit}
						onStop={onStop}
						stopOnEscape={stopOnEscape}
						steerByDefault={steerByDefault}
						onEmptyModifierSubmit={onEmptyModifierSubmit}
						allowEmptySubmit={allowEmptySubmit}
						disabled={disabled}
						pending={pending}
						uploading={uploading}
						autoFocus={autoFocus}
						onAttachmentClick={onAttachmentClick}
						chipForPaste={chipForPaste}
						localFiles={localFiles}
						history={history}
					/>
				</ChipRenderProvider>
			</LexicalRoot>
		</div>
	);
}
