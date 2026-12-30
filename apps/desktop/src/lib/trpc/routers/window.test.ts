import { afterEach, describe, expect, test } from "bun:test";
import { menuEmitter, type NewWindowEvent } from "main/lib/menu-events";
import { createWindowRouter } from "./window";

const caller = () => createWindowRouter().createCaller({} as never);

describe("window.openNew", () => {
	const events: NewWindowEvent[] = [];
	const record = (event: NewWindowEvent) => events.push(event);

	afterEach(() => {
		menuEmitter.off("new-window", record);
		events.length = 0;
	});

	test("asks for a window and says where the request came from", async () => {
		menuEmitter.on("new-window", record);
		await caller().openNew({ source: "organization_menu" });
		expect(events).toEqual([{ source: "organization_menu", orgId: null }]);
	});

	test("refuses a source only the main process can report", async () => {
		menuEmitter.on("new-window", record);
		await expect(
			caller().openNew({ source: "menu" } as never),
		).rejects.toThrow();
		expect(events).toEqual([]);
	});
});
