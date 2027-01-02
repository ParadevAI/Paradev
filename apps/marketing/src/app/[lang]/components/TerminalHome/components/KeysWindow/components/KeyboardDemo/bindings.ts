import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export type Keymap = "mac" | "linux";

export interface Binding {
	id: string;
	mac: string;
	linux: string;
	label: MessageDescriptor;
	coversDigits?: boolean;
}

export const MODIFIERS = ["meta", "ctrl", "shift", "alt"] as const;

export type Modifier = (typeof MODIFIERS)[number];

export const SPOKEN_MODIFIERS: Record<Keymap, Record<Modifier, string>> = {
	mac: { meta: "Command", ctrl: "Control", shift: "Shift", alt: "Option" },
	linux: { meta: "Super", ctrl: "Ctrl", shift: "Shift", alt: "Alt" },
};

export const LAYERS: Record<Keymap, { id: string; caption: string }[]> = {
	mac: [
		{ id: "meta", caption: "⌘" },
		{ id: "meta+shift", caption: "⌘⇧" },
		{ id: "meta+alt", caption: "⌘⌥" },
		{ id: "ctrl", caption: "⌃" },
	],
	linux: [
		{ id: "ctrl+shift", caption: "Ctrl Shift" },
		{ id: "ctrl+shift+alt", caption: "Ctrl Shift Alt" },
		{ id: "ctrl", caption: "Ctrl" },
	],
};

export const BINDINGS: Binding[] = [
	{
		id: "JUMP_TO_WORKSPACE_1",
		mac: "meta+1",
		linux: "ctrl+shift+1",
		label: msg({ message: "Switch to Workspace 1-9" }),
		coversDigits: true,
	},
	{
		id: "NEW_WORKSPACE",
		mac: "meta+n",
		linux: "ctrl+shift+n",
		label: msg({ message: "New Workspace" }),
	},
	{
		id: "QUICK_CREATE_WORKSPACE",
		mac: "meta+shift+n",
		linux: "ctrl+shift+alt+n",
		label: msg({ message: "Quick Create Workspace" }),
	},
	{
		id: "OPEN_PROJECT",
		mac: "meta+shift+o",
		linux: "ctrl+shift+alt+o",
		label: msg({ message: "Add Project from Folder" }),
	},
	{
		id: "PREV_WORKSPACE",
		mac: "meta+alt+up",
		linux: "ctrl+shift+alt+up",
		label: msg({ message: "Previous Workspace" }),
	},
	{
		id: "NEXT_WORKSPACE",
		mac: "meta+alt+down",
		linux: "ctrl+shift+alt+down",
		label: msg({ message: "Next Workspace" }),
	},
	{
		id: "OPEN_IN_APP",
		mac: "meta+o",
		linux: "ctrl+shift+o",
		label: msg({ message: "Open in Editor" }),
	},
	{
		id: "COPY_PATH",
		mac: "meta+shift+c",
		linux: "ctrl+shift+alt+c",
		label: msg({ message: "Copy Path" }),
	},
	{
		id: "TOGGLE_SIDEBAR",
		mac: "meta+l",
		linux: "ctrl+shift+l",
		label: msg({ message: "Toggle Right Sidebar" }),
	},
	{
		id: "OPEN_DIFF_VIEWER",
		mac: "meta+shift+g",
		linux: "ctrl+shift+alt+g",
		label: msg({ message: "Open Changes" }),
	},
	{
		id: "OPEN_PR",
		mac: "meta+shift+p",
		linux: "ctrl+shift+alt+p",
		label: msg({ message: "Open Pull Request" }),
	},
	{
		id: "TOGGLE_WORKSPACE_SIDEBAR",
		mac: "meta+b",
		linux: "ctrl+shift+b",
		label: msg({ message: "Toggle Workspaces Sidebar" }),
	},
	{
		id: "SPLIT_RIGHT",
		mac: "meta+d",
		linux: "ctrl+shift+d",
		label: msg({ message: "Split Right" }),
	},
	{
		id: "SPLIT_DOWN",
		mac: "meta+shift+d",
		linux: "ctrl+shift+alt+d",
		label: msg({ message: "Split Down" }),
	},
	{
		id: "SPLIT_AUTO",
		mac: "meta+e",
		linux: "ctrl+shift+e",
		label: msg({ message: "Split Along Longer Side" }),
	},
	{
		id: "CLOSE_PANE",
		mac: "meta+w",
		linux: "ctrl+shift+w",
		label: msg({ message: "Close Pane" }),
	},
	{
		id: "QUICK_OPEN",
		mac: "meta+p",
		linux: "ctrl+shift+p",
		label: msg({ message: "Quick Open File" }),
	},
	{
		id: "NEW_BROWSER",
		mac: "meta+shift+b",
		linux: "ctrl+shift+alt+b",
		label: msg({ message: "New Browser" }),
	},
	{
		id: "NEW_CHAT",
		mac: "meta+t",
		linux: "ctrl+shift+alt+j",
		label: msg({ message: "New Chat" }),
	},
	{
		id: "FOCUS_CHAT_INPUT",
		mac: "meta+j",
		linux: "ctrl+shift+j",
		label: msg({ message: "Focus Chat Input" }),
	},
	{
		id: "NEW_GROUP",
		mac: "ctrl+backquote",
		linux: "ctrl+shift+t",
		label: msg({ message: "New Terminal" }),
	},
	{
		id: "CLEAR_TERMINAL",
		mac: "meta+k",
		linux: "ctrl+shift+k",
		label: msg({ message: "Clear Terminal" }),
	},
	{
		id: "FIND_IN_TERMINAL",
		mac: "meta+f",
		linux: "ctrl+shift+f",
		label: msg({ message: "Find in Terminal" }),
	},
	{
		id: "CLOSE_TAB",
		mac: "meta+shift+w",
		linux: "ctrl+shift+alt+w",
		label: msg({ message: "Close Tab" }),
	},
	{
		id: "REOPEN_TAB",
		mac: "meta+shift+r",
		linux: "ctrl+shift+alt+r",
		label: msg({ message: "Reopen Closed Tab" }),
	},
	{
		id: "PREV_TAB",
		mac: "meta+alt+left",
		linux: "ctrl+shift+alt+left",
		label: msg({ message: "Previous Tab" }),
	},
	{
		id: "NEXT_TAB",
		mac: "meta+alt+right",
		linux: "ctrl+shift+alt+right",
		label: msg({ message: "Next Tab" }),
	},
	{
		id: "JUMP_TO_TAB_1",
		mac: "meta+alt+1",
		linux: "ctrl+shift+alt+1",
		label: msg({ message: "Switch to Tab 1-9" }),
		coversDigits: true,
	},
	{
		id: "OPEN_PRESET_1",
		mac: "ctrl+1",
		linux: "ctrl+1",
		label: msg({ message: "Open Terminal Script 1-9" }),
		coversDigits: true,
	},
	{
		id: "OPEN_SETTINGS",
		mac: "meta+comma",
		linux: "ctrl+comma",
		label: msg({ message: "Open Settings" }),
	},
	{
		id: "SHOW_HOTKEYS",
		mac: "meta+slash",
		linux: "ctrl+shift+slash",
		label: msg({ message: "Show Keyboard Shortcuts" }),
	},
	{
		id: "OPEN_COMMAND_PALETTE",
		mac: "meta+shift+k",
		linux: "ctrl+shift+k",
		label: msg({ message: "Open Command Palette" }),
	},
	{
		id: "CHECK_RESOURCES",
		mac: "meta+shift+u",
		linux: "ctrl+shift+alt+u",
		label: msg({ message: "Check Resources" }),
	},
];

const KEY_ID_BY_SIGN: Record<string, string> = {
	"`": "backquote",
	",": "comma",
	"/": "slash",
};

export function typedKeyId(typed: string): string | undefined {
	return (
		KEY_ID_BY_SIGN[typed] ??
		(/^[a-z0-9]$/i.test(typed) ? typed.toLowerCase() : undefined)
	);
}

const KEY_GLYPHS: Record<string, string> = {
	backquote: "`",
	comma: ",",
	slash: "/",
	up: "↑",
	down: "↓",
	left: "←",
	right: "→",
};

function splitChord(chord: string): { layer: string; key: string } {
	const at = chord.lastIndexOf("+");
	return { layer: chord.slice(0, at), key: chord.slice(at + 1) };
}

export function chordCaption(keymap: Keymap, chord: string): string {
	const { layer, key } = splitChord(chord);
	const modifiers = LAYERS[keymap].find(({ id }) => id === layer)?.caption;
	return [modifiers, KEY_GLYPHS[key] ?? key.toUpperCase()].join(
		keymap === "mac" ? "" : " ",
	);
}

export function layerBindings(
	keymap: Keymap,
	layer: string,
): Map<string, Binding> {
	const keys = new Map<string, Binding>();
	for (const binding of BINDINGS) {
		const chord = splitChord(binding[keymap]);
		if (chord.layer !== layer) continue;
		for (const key of binding.coversDigits ? "123456789" : [chord.key]) {
			if (!keys.has(key)) keys.set(key, binding);
		}
	}
	return keys;
}

export function toggleModifier(
	keymap: Keymap,
	layer: string,
	modifier: Modifier,
): string {
	const layers = LAYERS[keymap].map(({ id }) => id);
	const held = layer.split("+");
	const toggled = MODIFIERS.filter(
		(name) => held.includes(name) !== (name === modifier),
	).join("+");
	if (layers.includes(toggled)) return toggled;
	return layers.find((id) => id.split("+").includes(modifier)) ?? layer;
}
