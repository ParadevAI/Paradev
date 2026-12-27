import { afterEach, expect, test } from "bun:test";
import { isUnclaimedEscape } from "./isUnclaimedEscape";

afterEach(() => {
	document.body.innerHTML = "";
});

function press(html: string, init: KeyboardEventInit = {}, prevent = false) {
	document.body.innerHTML = html;
	const target = document.querySelector("[data-target]") ?? document.body;
	let claimed = false;
	const onKeyDown = (event: KeyboardEvent) => {
		if (prevent) event.preventDefault();
		claimed = isUnclaimedEscape(event);
	};
	window.addEventListener("keydown", onKeyDown);
	target.dispatchEvent(
		new KeyboardEvent("keydown", {
			key: "Escape",
			bubbles: true,
			cancelable: true,
			...init,
		}),
	);
	window.removeEventListener("keydown", onKeyDown);
	return claimed;
}

test("escape from the page, a sidebar row or the transcript goes to the composer", () => {
	expect(press("")).toBe(true);
	expect(press('<div role="button" tabindex="0" data-target></div>')).toBe(
		true,
	);
	expect(press('<div role="region" tabindex="0" data-target></div>')).toBe(
		true,
	);
});

test("escape in a text field or an open overlay stays there", () => {
	expect(press("<input data-target />")).toBe(false);
	expect(press("<div contenteditable><span data-target></span></div>")).toBe(
		false,
	);
	expect(press('<div role="dialog"><button data-target></button></div>')).toBe(
		false,
	);
	expect(press('<div role="menu"><div data-target></div></div>')).toBe(false);
});

test("an escape already handled, a chord or another key is left alone", () => {
	expect(press("", {}, true)).toBe(false);
	expect(press("", { shiftKey: true })).toBe(false);
	expect(press("", { key: "Enter" })).toBe(false);
});
