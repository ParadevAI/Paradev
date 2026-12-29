import { afterEach, expect, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, fireEvent, render, screen, waitFor } = await import(
	"@testing-library/react"
);
const { SlugDialog } = await import("./SlugDialog");

const originalFetch = globalThis.fetch;

afterEach(() => {
	cleanup();
	globalThis.fetch = originalFetch;
});

test("Save is disabled while the new slug is being saved", async () => {
	const failUpdate: Array<(error: Error) => void> = [];
	globalThis.fetch = Object.assign(
		() =>
			new Promise<Response>((_resolve, reject) => {
				failUpdate.push(reject);
			}),
		{ preconnect: originalFetch.preconnect },
	);
	render(
		<SlugDialog
			open
			onOpenChange={() => {}}
			organizationId="organization-1"
			currentSlug="acme"
		/>,
	);
	fireEvent.change(screen.getByPlaceholderText("acme-inc"), {
		target: { value: "acme-labs" },
	});
	const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
	expect(save.disabled).toBe(false);

	fireEvent.click(save);
	await waitFor(() => expect(failUpdate).toHaveLength(1));
	expect(save.disabled).toBe(true);

	await act(async () => failUpdate[0]?.(new Error("offline")));
	await waitFor(() => expect(save.disabled).toBe(false));
});
