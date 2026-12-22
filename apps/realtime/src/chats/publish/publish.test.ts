import { describe, expect, spyOn, test } from "bun:test";
import {
	chatsGroupChannel,
	chatsUserChannel,
} from "@superset/shared/chats-realtime";
import { parseChatsPublish, publishToChannels } from "./publish";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const GROUP = chatsGroupChannel("33333333-3333-4333-8333-333333333333");
const data = { type: "message.created" };

const request = (body: object) => {
	const publish = parseChatsPublish(body);
	if (!publish) throw new Error("the request was refused");
	return publish;
};

/** Channels that record what reaches them; `failures` says how many times each refuses first. */
function channels(failures: Record<string, number> = {}) {
	const got: { channel: string; transient: boolean; fromGroup: boolean }[] = [];
	const left = { ...failures };
	return {
		got,
		stub: () => ({
			publish: async (
				channel: string,
				_data: string,
				kind: { transient: boolean; fromGroup: boolean },
			) => {
				if (left[channel]) {
					left[channel]--;
					throw new Error("the object was reset");
				}
				got.push({ channel, ...kind });
			},
		}),
	};
}

describe("a publish request", () => {
	test("without user ids, as an older API sends it, goes to the named channel only", async () => {
		const { got, stub } = channels();
		await publishToChannels(request({ channel: GROUP, data }), stub);
		expect(got).toEqual([
			{ channel: GROUP, transient: false, fromGroup: false },
		]);
	});

	test("a group's event also reaches each member's user channel once, and an ephemeral one stays so everywhere", async () => {
		const { got, stub } = channels();
		await publishToChannels(
			request({ channel: GROUP, userIds: [A, B, A], data, ephemeral: true }),
			stub,
		);
		expect(got).toEqual([
			{ channel: GROUP, transient: true, fromGroup: false },
			{ channel: chatsUserChannel(A), transient: true, fromGroup: true },
			{ channel: chatsUserChannel(B), transient: true, fromGroup: true },
		]);
	});

	test("is refused with a bad channel, a bad user id, no data, or user ids on a user channel", () => {
		for (const body of [
			null,
			{ channel: "group:nope", data },
			{ channel: GROUP },
			{ channel: GROUP, userIds: ["nope"], data },
			{ channel: GROUP, userIds: A, data },
			{ channel: chatsUserChannel(A), userIds: [B], data },
		]) {
			expect(parseChatsPublish(body)).toBeNull();
		}
	});
});

describe("a channel that fails", () => {
	test("is tried again alone, so the others don't get the event twice", async () => {
		const { got, stub } = channels({ [chatsUserChannel(A)]: 1 });
		await publishToChannels(
			request({ channel: GROUP, userIds: [A, B], data }),
			stub,
		);
		expect(got.map((entry) => entry.channel).sort()).toEqual(
			[GROUP, chatsUserChannel(A), chatsUserChannel(B)].sort(),
		);
	});

	test("fails the request only when no channel got the event", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		const publish = request({ channel: GROUP, userIds: [A], data });
		await publishToChannels(publish, channels({ [GROUP]: 2 }).stub);
		await expect(
			publishToChannels(
				publish,
				channels({ [GROUP]: 2, [chatsUserChannel(A)]: 2 }).stub,
			),
		).rejects.toThrow("the object was reset");
		warn.mockRestore();
	});
});
