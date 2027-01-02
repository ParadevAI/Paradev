import type { Keymap, Modifier } from "../../bindings";

export interface KeyCap {
	id: string;
	cap: string;
	width: number;
	phoneWidth?: number;
	modifier?: Modifier;
}

export const ROW_WIDTH = 60;
export const PHONE_ROW_WIDTH = 11;

const key = (id: string, cap = id.toUpperCase()): KeyCap => ({
	id,
	cap,
	width: 4,
	phoneWidth: 1,
});

const letters = (row: string) => Array.from(row, (letter) => key(letter));

const BOTTOM_LEFT: Record<Keymap, KeyCap[]> = {
	mac: [
		{ id: "ctrl", cap: "⌃", width: 6, phoneWidth: 1, modifier: "ctrl" },
		{ id: "altleft", cap: "⌥", width: 5, phoneWidth: 1, modifier: "alt" },
		{ id: "metaleft", cap: "⌘", width: 6, phoneWidth: 1, modifier: "meta" },
		{ id: "space", cap: "", width: 21, phoneWidth: 4 },
		{ id: "metaright", cap: "⌘", width: 6, modifier: "meta" },
	],
	linux: [
		{ id: "ctrl", cap: "Ctrl", width: 6, phoneWidth: 2, modifier: "ctrl" },
		{ id: "super", cap: "Super", width: 5 },
		{ id: "altleft", cap: "Alt", width: 6, phoneWidth: 2, modifier: "alt" },
		{ id: "space", cap: "", width: 21, phoneWidth: 3 },
		{ id: "altright", cap: "Alt", width: 6, modifier: "alt" },
	],
};

export function keyRows(keymap: Keymap): KeyCap[][] {
	const shift = keymap === "mac" ? "⇧" : "Shift";
	return [
		[
			key("backquote", "`"),
			...letters("1234567890"),
			{ id: "minus", cap: "-", width: 4 },
			{ id: "equal", cap: "=", width: 4 },
			{ id: "backspace", cap: "⌫", width: 8 },
		],
		[
			{ id: "tab", cap: "⇥", width: 6 },
			...letters("qwertyuiop"),
			key("bracketleft", "["),
			{ id: "bracketright", cap: "]", width: 4 },
			{ id: "backslash", cap: "\\", width: 6 },
		],
		[
			{ id: "capslock", cap: "⇪", width: 7 },
			...letters("asdfghjkl"),
			key("semicolon", ";"),
			key("quote", "'"),
			{ id: "enter", cap: "↵", width: 9 },
		],
		[
			{ id: "shiftleft", cap: "⇧", width: 9, phoneWidth: 1, modifier: "shift" },
			...letters("zxcvbnm"),
			key("comma", ","),
			key("period", "."),
			key("slash", "/"),
			{ id: "shiftright", cap: shift, width: 11, modifier: "shift" },
		],
		[
			...BOTTOM_LEFT[keymap],
			key("left", "←"),
			key("up", "↑"),
			key("down", "↓"),
			key("right", "→"),
		],
	];
}
