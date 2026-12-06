import { afterEach, describe, expect, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, render } = await import("@testing-library/react");
const { ThemedToaster } = await import("./ThemedToaster");

afterEach(cleanup);

describe("ThemedToaster", () => {
	test("mounts as a body-level layer so a native browser view gives way to toasts", () => {
		const { container } = render(<ThemedToaster />);

		const toaster = document.querySelector(
			'section[aria-label^="Notifications"]',
		);
		expect(toaster?.parentElement).toBe(document.body);
		expect(container.contains(toaster)).toBe(false);
	});
});
