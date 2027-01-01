import { afterAll, afterEach, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { ComposerEdit, ComposerHandle } from "./Composer.types";

registerDom();
afterAll(unregisterDom);

const UNUSED_PARTS = [
	"ComposerAttachmentTray",
	"ComposerDictationPill",
	"ComposerImageViewer",
	"ComposerModeMenu",
	"ComposerQuickKeys",
	"ComposerSessionTabs",
	"ComposerSlashSuggestions",
];
const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
mockNative({
	"react-native": {
		ActivityIndicator: () => <div role="progressbar" />,
		Animated: { View: Box },
		Keyboard: { addListener: () => ({ remove: () => {} }) },
		Pressable: ({
			accessibilityLabel,
			disabled,
			onPress,
		}: {
			accessibilityLabel?: string;
			disabled?: boolean;
			onPress?: () => void;
		}) => (
			<button
				type="button"
				aria-label={accessibilityLabel}
				disabled={disabled}
				onClick={onPress}
			/>
		),
		StyleSheet: { create: (styles: unknown) => styles },
		Text: Box,
		TextInput: ({
			value,
			onChangeText,
		}: {
			value: string;
			onChangeText: (text: string) => void;
		}) => (
			<textarea
				value={value}
				onChange={(event) => onChangeText(event.target.value)}
			/>
		),
		View: Box,
	},
	"react-native-safe-area-context": {
		useSafeAreaInsets: () => ({ bottom: 0 }),
	},
	"@/modules/composer/src/utils/dictation": { dictation: { available: false } },
	"@/modules/composer/src/utils/fileThumbnail": { fileThumbnail: () => null },
	"@/modules/composer/src/hooks/useAttachmentPaste": {
		useAttachmentPaste: () => ({ canPaste: false }),
	},
	"@/modules/composer/src/hooks/useSwipeToDismiss": {
		useSwipeToDismiss: () => ({}),
	},
	...Object.fromEntries(
		UNUSED_PARTS.map((name) => [
			`@/modules/composer/src/components/${name}`,
			{ [name]: () => null, showImage: () => {} },
		]),
	),
});
const { act, cleanup, fireEvent, render, screen } = await import(
	"@testing-library/react"
);
const { Composer } = await import("./Composer");
afterEach(cleanup);

const edit = (id: string, text: string): ComposerEdit => ({
	id,
	text,
	title: "Editing message",
	note: "Later messages are removed.",
	cancelLabel: "Cancel edit",
	saveLabel: "Save edit",
});
const field = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const type = (value: string) =>
	fireEvent.change(field(), { target: { value } });
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));

test("the draft waits untouched while a sent message is edited", () => {
	const drafts: string[] = [];
	const edits: string[][] = [];
	const composer = { current: null as ComposerHandle | null };
	const show = (open?: ComposerEdit) => (
		<Composer
			ref={composer}
			initialDraft="half a draft"
			edit={open}
			onDraftChange={(text) => drafts.push(text)}
			onEditChange={(...change) => edits.push(change)}
		/>
	);
	const view = render(show());
	view.rerender(show(edit("a", "fix teh typo")));
	expect(field().value).toBe("fix teh typo");
	type("fix the typo");
	expect(edits).toEqual([["a", "fix the typo"]]);

	act(() => composer.current?.appendDraft("a returned prompt"));
	expect(field().value).toBe("fix the typo");
	expect(drafts).toEqual(["half a draft a returned prompt"]);

	view.rerender(show(edit("b", "another message")));
	expect(field().value).toBe("another message");
	view.rerender(show());
	expect(field().value).toBe("half a draft a returned prompt");
});

test("an edit is saved with the same text, but not when empty", () => {
	const saved: string[] = [];
	render(
		<Composer
			canStop
			edit={edit("a", "fix teh typo")}
			onEditSubmit={(text) => saved.push(text)}
			onSubmit={() => saved.push("sent as a new message")}
		/>,
	);
	press("Save edit");
	expect(saved).toEqual(["fix teh typo"]);
	type("  ");
	press("Save edit");
	expect(saved).toHaveLength(1);
	expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
});
