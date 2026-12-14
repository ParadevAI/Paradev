import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Progress } from "./progress";

function indicatorTransform(html: string) {
	return html.match(/transform:\s*([^;"]+)/)?.[1];
}

describe("Progress", () => {
	test("scales the value to max", () => {
		const html = renderToStaticMarkup(<Progress value={3} max={8} />);
		expect(indicatorTransform(html)).toBe("translateX(-62.5%)");
	});

	test("uses 100 as the default max", () => {
		const html = renderToStaticMarkup(<Progress value={42} />);
		expect(indicatorTransform(html)).toBe("translateX(-58%)");
	});

	test("fills the track when there is no value", () => {
		const html = renderToStaticMarkup(<Progress value={null} />);
		expect(html).toContain('data-state="indeterminate"');
		expect(indicatorTransform(html)).toBe("translateX(0%)");
	});

	test("clamps a value above max to a full, determinate bar", () => {
		const html = renderToStaticMarkup(<Progress value={150} />);
		expect(html).toContain('data-state="complete"');
		expect(html).toContain('aria-valuenow="100"');
		expect(indicatorTransform(html)).toBe("translateX(0%)");
	});

	test("shows a non-finite value as indeterminate", () => {
		for (const value of [Number.NaN, Number.POSITIVE_INFINITY]) {
			const html = renderToStaticMarkup(<Progress value={value} />);
			expect(html).toContain('data-state="indeterminate"');
			expect(indicatorTransform(html)).toBe("translateX(0%)");
		}
	});

	test("uses the default max when max is not a positive number", () => {
		for (const max of [0, -5, Number.NaN]) {
			const html = renderToStaticMarkup(<Progress value={42} max={max} />);
			expect(html).toContain('aria-valuemax="100"');
			expect(indicatorTransform(html)).toBe("translateX(-58%)");
		}
	});
});
