import { afterEach, describe, expect, test } from "bun:test";
import type { DesktopNotice } from "@superset/shared/desktop-notices";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, render, screen, waitFor } = await import(
	"@testing-library/react"
);
const { PreUpdateConfirmPopover } = await import("./PreUpdateConfirmPopover");

afterEach(cleanup);

const notice = {
	id: "pre-update-test",
	body: "### Before you update\n\nRead **this** first.",
} as DesktopNotice;

function noticeTitle() {
	return [...document.querySelectorAll("h3")].find(
		(heading) => heading.textContent === "Before you update",
	);
}

describe("PreUpdateConfirmPopover", () => {
	test("never offers Continue update before the notice is on screen, and keeps the pill mounted", async () => {
		const seen: boolean[] = [];
		const observer = new MutationObserver(() => {
			if (screen.queryByRole("button", { name: "Continue update" }))
				seen.push(!!noticeTitle());
		});
		observer.observe(document.body, { childList: true, subtree: true });

		const view = (open: boolean) => (
			<PreUpdateConfirmPopover
				open={open}
				notice={notice}
				onConfirm={() => {}}
				onCancel={() => {}}
			>
				<button type="button">update</button>
			</PreUpdateConfirmPopover>
		);
		const { rerender } = render(view(false));
		if (screen.queryByRole("button", { name: "Continue update" }))
			seen.push(!!noticeTitle());
		const pill = screen.getByRole("button", { name: "update" });
		rerender(view(true));
		if (screen.queryByRole("button", { name: "Continue update" }))
			seen.push(!!noticeTitle());

		await waitFor(() => expect(noticeTitle()).toBeDefined(), {
			timeout: 4000,
		});
		observer.disconnect();
		expect(screen.getByRole("button", { name: "update" })).toBe(pill);
		expect(seen.length).toBeGreaterThan(0);
		expect(seen.every(Boolean)).toBe(true);
	});
});
