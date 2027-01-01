import { expect, test } from "bun:test";
import { editorScrollDelta } from "./editorScrollDelta";

const VISIBLE = { top: 120, bottom: 540 };

test.each([
	["fits", { top: 200, bottom: 400 }, 0],
	["buttons behind the keyboard", { top: 480, bottom: 600 }, 60],
	["first line behind the header", { top: 90, bottom: 210 }, -30],
	["taller than the space", { top: 60, bottom: 530 }, -10],
])("an editor that %s", (_name, editor, delta) => {
	expect(editorScrollDelta(editor, VISIBLE)).toBe(delta);
});
