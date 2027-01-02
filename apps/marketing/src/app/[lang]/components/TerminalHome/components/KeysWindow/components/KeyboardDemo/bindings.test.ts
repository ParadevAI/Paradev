import { describe, expect, test } from "bun:test";
import {
	BINDINGS,
	chordCaption,
	type Keymap,
	LAYERS,
	layerBindings,
	MODIFIERS,
	toggleModifier,
} from "./bindings";
import { keyRows } from "./components/Keyboard/keyRows";

const REGISTRY = await Bun.file(
	new URL(
		"../../../../../../../../../../desktop/src/renderer/hotkeys/registry.ts",
		import.meta.url,
	),
).text();

const KEYMAPS: Keymap[] = ["mac", "linux"];

describe("BINDINGS", () => {
	test.each(BINDINGS)("$id matches the desktop app", (binding) => {
		const entry = REGISTRY.match(
			new RegExp(`^\\t${binding.id}: \\{[\\s\\S]*?^\\t\\},`, "m"),
		)?.[0].replaceAll(/L\(("[^"]+")\)/g, "$1");
		expect(entry).toContain(`mac: "${binding.mac}"`);
		expect(entry).toContain(`linux: "${binding.linux}"`);
		if (!binding.coversDigits) {
			expect(entry).toContain(`message: "${binding.label.message}"`);
		}
	});

	test.each(KEYMAPS)("every %s key is on the drawn keyboard", (keymap) => {
		const drawn = keyRows(keymap)
			.flat()
			.filter(({ phoneWidth }) => phoneWidth)
			.map(({ id }) => id);
		for (const binding of BINDINGS) {
			const key = binding[keymap].split("+").at(-1);
			if (key) expect(drawn).toContain(key);
		}
	});
});

describe("LAYERS", () => {
	test.each(KEYMAPS)("%s ids name the modifiers in order", (keymap) => {
		for (const { id } of LAYERS[keymap]) {
			const held = id.split("+");
			expect(MODIFIERS.filter((name) => held.includes(name)).join("+")).toBe(
				id,
			);
		}
	});
});

describe("layerBindings", () => {
	test("puts one binding on the keys 1 to 9", () => {
		const keys = layerBindings("mac", "meta");
		expect(keys.get("9")?.id).toBe("JUMP_TO_WORKSPACE_1");
		expect(keys.get("d")?.id).toBe("SPLIT_RIGHT");
		expect(keys.has("0")).toBe(false);
	});
});

describe("toggleModifier", () => {
	test("adds and removes a modifier", () => {
		expect(toggleModifier("mac", "meta", "shift")).toBe("meta+shift");
		expect(toggleModifier("mac", "meta+shift", "shift")).toBe("meta");
	});

	test("goes to a layer with the modifier when the combination has none", () => {
		expect(toggleModifier("mac", "meta+shift", "alt")).toBe("meta+alt");
		expect(toggleModifier("mac", "meta", "meta")).toBe("meta");
	});
});

describe("chordCaption", () => {
	test("writes a chord the way the platform does", () => {
		expect(chordCaption("mac", "meta+shift+d")).toBe("⌘⇧D");
		expect(chordCaption("linux", "ctrl+shift+t")).toBe("Ctrl Shift T");
		expect(chordCaption("mac", "ctrl+backquote")).toBe("⌃`");
	});
});
