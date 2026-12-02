type GuestKeyEvent = Electron.KeyboardInputEvent;
type GuestKeyModifier = NonNullable<GuestKeyEvent["modifiers"]>[number];

export type GuestEditCommand =
	| "selectAll"
	| "copy"
	| "cut"
	| "paste"
	| "undo"
	| "redo"
	| "delete";

export interface GuestKeyPlan {
	events: GuestKeyEvent[];
	/** Text a `char` event cannot carry; it goes in through the input method. */
	insertText: string | null;
	editCommands: GuestEditCommand[];
}

const NAMED_KEYS: Record<string, string> = {
	Enter: "Enter",
	Tab: "Tab",
	Backspace: "Backspace",
	Delete: "Delete",
	Escape: "Escape",
	ArrowUp: "Up",
	ArrowDown: "Down",
	ArrowLeft: "Left",
	ArrowRight: "Right",
	Home: "Home",
	End: "End",
	PageUp: "PageUp",
	PageDown: "PageDown",
	Insert: "Insert",
	Shift: "Shift",
	Control: "Control",
	Alt: "Alt",
	Meta: "Meta",
	" ": "Space",
};

const CODE_KEYS: Record<string, string> = {
	Space: "Space",
	Minus: "-",
	Equal: "=",
	BracketLeft: "[",
	BracketRight: "]",
	Backslash: "\\",
	Semicolon: ";",
	Quote: "'",
	Backquote: "`",
	Comma: ",",
	Period: ".",
	Slash: "/",
	NumpadEnter: "Enter",
	ShiftLeft: "Shift",
	ShiftRight: "Shift",
	ControlLeft: "Control",
	ControlRight: "Control",
	AltLeft: "Alt",
	AltRight: "Alt",
	MetaLeft: "Meta",
	MetaRight: "Meta",
};

const VIRTUAL_KEYS: Record<number, string> = {
	8: "Backspace",
	9: "Tab",
	13: "Enter",
	16: "Shift",
	17: "Control",
	18: "Alt",
	27: "Escape",
	32: "Space",
	33: "PageUp",
	34: "PageDown",
	35: "End",
	36: "Home",
	37: "Left",
	38: "Up",
	39: "Right",
	40: "Down",
	45: "Insert",
	46: "Delete",
	91: "Meta",
	93: "Meta",
};

const EDIT_COMMANDS = new Set<string>([
	"selectAll",
	"copy",
	"cut",
	"paste",
	"undo",
	"redo",
	"delete",
]);

const FUNCTION_KEY = /^F([1-9]|1\d|2[0-4])$/;
const PRINTABLE_ASCII = /^[\x20-\x7e]$/;
/** Tab or Escape sent as text: Chromium acts on the key and types nothing. */
function isControlCharacter(text: string): boolean {
	if (text.length !== 1 || text === "\r" || text === "\n") return false;
	const code = text.charCodeAt(0);
	return code < 0x20 || code === 0x7f;
}

function keyCodeFor(params: Record<string, unknown>): string | null {
	const { key, code, windowsVirtualKeyCode: virtualKey } = params;
	if (typeof key === "string") {
		if (NAMED_KEYS[key]) return NAMED_KEYS[key];
		if (FUNCTION_KEY.test(key)) return key;
		if (PRINTABLE_ASCII.test(key)) return key;
	}
	if (typeof code === "string") {
		if (NAMED_KEYS[code]) return NAMED_KEYS[code];
		if (CODE_KEYS[code]) return CODE_KEYS[code];
		if (FUNCTION_KEY.test(code)) return code;
		const letter = /^Key([A-Z])$/.exec(code);
		if (letter?.[1]) return letter[1].toLowerCase();
		const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
		if (digit?.[1]) return digit[1];
	}
	if (typeof virtualKey === "number") {
		if (VIRTUAL_KEYS[virtualKey]) return VIRTUAL_KEYS[virtualKey];
		if (virtualKey >= 65 && virtualKey <= 90) {
			return String.fromCharCode(virtualKey).toLowerCase();
		}
		if (virtualKey >= 48 && virtualKey <= 57) {
			return String.fromCharCode(virtualKey);
		}
		if (virtualKey >= 112 && virtualKey <= 135) return `F${virtualKey - 111}`;
	}
	return null;
}

function modifiersFor(params: Record<string, unknown>): GuestKeyModifier[] {
	const mask = typeof params.modifiers === "number" ? params.modifiers : 0;
	const modifiers: GuestKeyModifier[] = [];
	if (mask & 1) modifiers.push("alt");
	if (mask & 2) modifiers.push("control");
	if (mask & 4) modifiers.push("meta");
	if (mask & 8) modifiers.push("shift");
	if (params.autoRepeat === true) modifiers.push("isautorepeat");
	if (params.isKeypad === true) modifiers.push("iskeypad");
	return modifiers;
}

const MAC_SHORTCUTS: Record<string, GuestEditCommand> = {
	a: "selectAll",
	c: "copy",
	x: "cut",
	v: "paste",
	z: "undo",
};

/**
 * On macOS the system turns Command shortcuts into edit commands before the
 * page sees the key, so an input event alone does not select, copy or paste.
 */
function macShortcutCommand(
	input: Record<string, unknown>,
	platform: NodeJS.Platform,
): GuestEditCommand | null {
	if (platform !== "darwin") return null;
	const mask = typeof input.modifiers === "number" ? input.modifiers : 0;
	if ((mask & 7) !== 4) return null;
	const key = typeof input.key === "string" ? input.key.toLowerCase() : "";
	const command = MAC_SHORTCUTS[key];
	if (!command) return null;
	return command === "undo" && mask & 8 ? "redo" : command;
}

/**
 * Chromium sends `Input.dispatchKeyEvent` to the focused frame of the whole
 * window, not to the debugged guest. This turns the command into input events
 * for the guest's own widget. Returns null when the key cannot be expressed.
 */
export function planGuestKeyEvent(
	params: unknown,
	platform: NodeJS.Platform = process.platform,
): GuestKeyPlan | null {
	if (!params || typeof params !== "object") return null;
	const input = params as Record<string, unknown>;
	const { type } = input;
	const text = typeof input.text === "string" ? input.text : "";
	const modifiers = modifiersFor(input);
	const keyCode = keyCodeFor(input);
	const named = Array.isArray(input.commands)
		? (input.commands.filter(
				(command) => typeof command === "string" && EDIT_COMMANDS.has(command),
			) as GuestEditCommand[])
		: [];
	const shortcut =
		named.length === 0 && type !== "keyUp" && type !== "char"
			? macShortcutCommand(input, platform)
			: null;
	const editCommands = shortcut ? [shortcut] : named;
	const plan: GuestKeyPlan = { events: [], insertText: null, editCommands };

	const addText = () => {
		if (!text || isControlCharacter(text)) return;
		if (text === "\r" || text === "\n" || PRINTABLE_ASCII.test(text)) {
			plan.events.push({ type: "char", keyCode: text, modifiers });
		} else {
			plan.insertText = text;
		}
	};

	if (type === "char") {
		if (!text) return null;
		addText();
		return plan;
	}
	if (type === "keyUp") {
		if (!keyCode) return null;
		plan.events.push({ type: "keyUp", keyCode, modifiers });
		return plan;
	}
	if (type !== "keyDown" && type !== "rawKeyDown") return null;
	if (!keyCode && !text) return null;
	if (keyCode) plan.events.push({ type: "keyDown", keyCode, modifiers });
	if (type === "keyDown" && editCommands.length === 0) addText();
	return plan;
}

/** Commands that make Chromium move window focus into the guest. */
export function isGuestPointerPress(method: string, params: unknown): boolean {
	const type = (params as { type?: unknown } | undefined)?.type;
	if (method === "Input.dispatchMouseEvent") return type === "mousePressed";
	if (method === "Input.dispatchTouchEvent") return type === "touchStart";
	return method === "Input.synthesizeTapGesture";
}
