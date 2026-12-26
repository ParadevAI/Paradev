import { afterEach, expect, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, render } = await import("@testing-library/react");
const React = await import("react");
const { QuotaWindowRow } = await import("./QuotaWindowRow");

afterEach(cleanup);

test("a window over its limit reads 100 percent", () => {
	const { container } = render(
		React.createElement(QuotaWindowRow, {
			window: {
				id: "weekly_scoped:Fable",
				label: "Weekly · Fable",
				usedPercent: 101,
				resetsAt: null,
			},
		}),
	);
	expect(container.textContent).toContain("100%");
	expect(container.textContent).not.toContain("101%");
});
