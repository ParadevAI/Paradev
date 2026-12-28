import { beforeEach, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { chatsGroupAgents, chatsTurns } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import { generateBoxKeys } from "./box-tokens";
import type { BoxProvider } from "./boxes";
import type { TurnDeps } from "./engine";
import { watchTicket } from "./watch";

const DEV = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const keys = generateBoxKeys();

let runtime: "box" | "function";

stub(db, {
	select: () => ({
		from: (table: unknown) => ({
			where: () =>
				table === chatsGroupAgents
					? Promise.resolve([{ agentId: DEV }])
					: {
							orderBy: () => ({
								limit: async () => (table === chatsTurns ? [{ runtime }] : []),
							}),
						},
		}),
	}),
});

beforeEach(() => {
	runtime = "box";
});

async function ticket() {
	const deps = {
		boxes: {
			status: async () => ({ id: "box_1", url: "https://box.test" }),
		} as Partial<BoxProvider> as BoxProvider,
		boxKeys: () => keys,
	} as Partial<TurnDeps> as TurnDeps;
	return watchTicket(deps, DEV, GROUP);
}

test("a box turn gets a ticket to the box's ACP stream", async () => {
	expect(await ticket()).toMatchObject({
		acpUrl: "wss://box.test/acp",
		sessionId: GROUP,
	});
});

test("a function turn gets no ticket", async () => {
	runtime = "function";
	expect(await ticket()).toBeNull();
});
