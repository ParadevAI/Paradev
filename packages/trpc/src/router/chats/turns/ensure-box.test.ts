import { expect, spyOn, test } from "bun:test";
import { db } from "@superset/db/client";
import { chatsAgents } from "@superset/db/schema";
import { jwtVerify } from "jose";
import { stub } from "../../../../test/stub";
import { generateBoxKeys } from "./box-tokens";
import { ensureBox, type TurnDeps } from "./engine";
import { memoryBoxes } from "./scripted";

const AGENT = crypto.randomUUID();

const recorded: unknown[] = [];

stub(db, {
	update: () => ({
		set: (values: unknown) => ({
			where: async () => {
				recorded.push(values);
			},
		}),
	}),
	select: () => ({
		from: (table: unknown) => ({
			where: async () =>
				table === chatsAgents
					? [
							{
								id: AGENT,
								name: "Ada",
								kind: "group",
								groupId: null,
								description: "",
							},
						]
					: [],
		}),
	}),
});

test("two callers that find the box stopped at the same moment start one box, and it is recorded as the Dev's", async () => {
	const keys = await generateBoxKeys();
	const boxes = memoryBoxes();
	const wake = spyOn(boxes, "wake");
	let started = 0;
	const deps = {
		boxes,
		boxKeys: async () => keys,
		boxApiUrl: "",
		fauxModel: true,
	} as Partial<TurnDeps> as TurnDeps;
	const onStart = async () => {
		started++;
	};

	const [first, second] = await Promise.all([
		ensureBox(deps, AGENT, { onStart }),
		ensureBox(deps, AGENT, { onStart }),
	]);

	expect(wake).toHaveBeenCalledTimes(1);
	expect(started).toBe(1);
	expect(second.boxId).toBe(first.boxId);
	const { payload } = await jwtVerify(second.token, keys.publicKey, {
		audience: first.boxId,
	});
	expect(payload.scope).toBe("exec");
	expect(recorded).toEqual([{ boxId: first.boxId }]);
});
