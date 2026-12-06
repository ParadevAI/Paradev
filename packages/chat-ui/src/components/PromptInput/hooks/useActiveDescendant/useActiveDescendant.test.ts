import { afterAll, afterEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useActiveDescendant } = await import("./useActiveDescendant");

afterEach(cleanup);
afterAll(() => {
	if (!alreadyRegistered) GlobalRegistrator.unregister();
});

test("a negative index sets no active descendant", () => {
	const owner = document.createElement("div");
	renderHook(() => useActiveDescendant(owner, "menu", -1));
	expect(owner.getAttribute("aria-controls")).toBe("menu");
	expect(owner.hasAttribute("aria-activedescendant")).toBe(false);
});

test("ids that another writer sets are put back while the index stays the same", async () => {
	const owner = document.createElement("div");
	renderHook(() => useActiveDescendant(owner, "menu", 0));
	expect(owner.getAttribute("aria-activedescendant")).toBe("menu-option-0");

	await act(async () => {
		owner.setAttribute("aria-controls", "typeahead-menu");
		owner.setAttribute("aria-activedescendant", "typeahead-item-0");
	});
	expect(owner.getAttribute("aria-controls")).toBe("menu");
	expect(owner.getAttribute("aria-activedescendant")).toBe("menu-option-0");
});

test("two menus on one editor do not rewrite each other's ids", async () => {
	const owner = document.createElement("div");
	renderHook(() => useActiveDescendant(owner, "commands", 0));
	renderHook(() => useActiveDescendant(owner, "mentions", 1));
	let writes = 0;
	const counter = new MutationObserver((records) => {
		writes += records.length;
	});
	counter.observe(owner, { attributes: true });
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 20));
	});
	counter.disconnect();
	expect(writes).toBe(0);
	expect(owner.getAttribute("aria-controls")).toBe("mentions");
	expect(owner.getAttribute("aria-activedescendant")).toBe("mentions-option-1");
});
