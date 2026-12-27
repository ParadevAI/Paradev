import { describe, expect, test } from "bun:test";
import { fitScale } from "./fitScale";

describe("fitScale", () => {
	const phone = { width: 375, height: 667 };

	test("a device that fits keeps its real size", () => {
		expect(fitScale(phone, { width: 800, height: 900 })).toBe(1);
	});

	test("a device wider or taller than the pane shrinks to the tighter side", () => {
		expect(fitScale(phone, { width: 300, height: 900 })).toBe(0.8);
		expect(fitScale(phone, { width: 800, height: 500 })).toBe(0.74);
	});

	test("a pane with no size yet does not scale", () => {
		expect(fitScale(phone, { width: 0, height: 0 })).toBe(1);
	});

	test("a pane far smaller than the device still gets a scale above zero", () => {
		expect(fitScale(phone, { width: 2, height: 2 })).toBe(0.01);
	});
});
