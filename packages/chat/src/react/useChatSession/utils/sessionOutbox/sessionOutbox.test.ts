import { expect, test } from "bun:test";
import { holdSessionOutbox, sessionOutbox } from "./sessionOutbox";

test("keeps the queued prompts of every session, however many, until each is sent", () => {
	const ids = Array.from({ length: 50 }, (_, index) => `many-${index}`);
	for (const id of ids) {
		const outbox = sessionOutbox(id);
		const detach = outbox.attach({ send: async () => {} });
		outbox.enqueue([{ type: "text", text: id }]);
		detach();
	}
	for (const id of ids) {
		expect(sessionOutbox(id).snapshot()).toMatchObject([
			{ content: [{ type: "text", text: id }] },
		]);
	}
});

test("lets go of a session's outbox once it is empty and no view sends from it", () => {
	const outbox = sessionOutbox("idle");
	const detach = outbox.attach({ send: async () => {} });
	const entry = outbox.enqueue([{ type: "text", text: "hello" }]);
	detach();
	expect(sessionOutbox("idle")).toBe(outbox);
	outbox.confirm(entry.clientId);
	expect(sessionOutbox("idle")).not.toBe(outbox);
});

test("a view that attaches again after the outbox was let go puts it back", () => {
	const outbox = sessionOutbox("back");
	outbox.attach({ send: async () => {} })();
	holdSessionOutbox("back", outbox);
	outbox.attach({ send: async () => {} });
	expect(sessionOutbox("back")).toBe(outbox);
});
