import { describe, expect, test } from "bun:test";
import type { SelectConnection } from "@superset/db/schema";
import type { GmailHistoryPage } from "@superset/trpc/integrations/google";
import { type MailboxSyncDeps, syncMailbox } from "./syncMailbox";

const connection = {
	id: "conn-1",
	organizationId: "org-1",
	connectedByUserId: "user-1",
	state: { provider: "google", gmail: { historyId: "100" } },
} as SelectConnection;

const NOW = Date.parse("2026-12-31T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const OPTIONS = { deadline: NOW + 30_000, latestHistoryId: "900" };

function page(
	ids: number[],
	nextPageToken?: string,
	historyId = "900",
): GmailHistoryPage {
	return {
		expired: false,
		historyId,
		nextPageToken,
		records: ids.map((id) => ({
			id: String(id),
			messages: [{ id: `m${id}`, labelIds: ["INBOX"] }],
		})),
	};
}

function harness(pages: GmailHistoryPage[], overrides = {}) {
	const calls = {
		fetched: [] as string[],
		saved: [] as string[],
		reset: [] as unknown[],
		profiles: 0,
		queued: [] as string[],
	};
	let nextPage = 0;
	const deps: MailboxSyncDeps = {
		now: () => NOW,
		isMailboxInUse: async () => true,
		getProfile: async () => {
			calls.profiles += 1;
			return { emailAddress: "a@b.test", historyId: "950" };
		},
		listAddedMessages: async () => pages[nextPage++] as GmailHistoryPage,
		getMessage: async (_connectionId, id) => {
			calls.fetched.push(id);
			return {
				id,
				threadId: id,
				labelIds: ["INBOX"],
				internalDate: String(NOW - DAY),
			};
		},
		findRecordedMessages: async () => [],
		ingest: async () => ({
			status: "dispatched",
			eventId: "e",
			matched: 1,
			considered: 1,
		}),
		patchGmailState: async (_connectionId, patch) => {
			calls.reset.push(patch);
		},
		advanceGmailHistoryId: async (_connectionId, historyId) => {
			calls.saved.push(historyId);
		},
		enqueueMailboxSync: async (connectionId) => {
			calls.queued.push(connectionId);
		},
		isQuotaError: (error) => (error as Error).message === "quota",
		...overrides,
	};
	return { calls, deps, nextPageRead: () => nextPage };
}

describe("syncMailbox", () => {
	test("saves each page, then the id the mailbox had at the first page", async () => {
		const { calls, deps } = harness([
			page([101, 102], "p2"),
			page([103], undefined, "999"),
		]);
		expect(await syncMailbox(connection, OPTIONS, deps)).toEqual({
			baseline: false,
			complete: true,
			recorded: 3,
			matched: 3,
		});
		expect(calls.saved).toEqual(["102", "103", "900"]);
		expect(calls.queued).toEqual([]);
	});

	test("out of time: keeps the position inside the page and queues the rest", async () => {
		let clock = NOW;
		const { calls, deps } = harness([page([101, 102, 103])], {
			now: () => clock,
			getMessage: async () => {
				clock += 20_000;
				return null;
			},
		});
		expect(await syncMailbox(connection, OPTIONS, deps)).toMatchObject({
			complete: false,
		});
		expect(calls.saved).toEqual(["102"]);
		expect(calls.queued).toEqual(["conn-1"]);
	});

	test("over quota: keeps the position and queues the rest", async () => {
		const { calls, deps } = harness([page([101, 102])], {
			getMessage: async (_connectionId: string, id: string) => {
				if (id === "m101") return null;
				throw new Error("quota");
			},
		});
		expect(await syncMailbox(connection, OPTIONS, deps)).toMatchObject({
			complete: false,
		});
		expect(calls.saved).toEqual(["101"]);
		expect(calls.queued).toEqual(["conn-1"]);
	});

	test("any other failure keeps the position and still throws", async () => {
		const { calls, deps } = harness([page([101, 102])], {
			getMessage: async (_connectionId: string, id: string) => {
				if (id === "m101") return null;
				throw new Error("no permission");
			},
		});
		await expect(syncMailbox(connection, OPTIONS, deps)).rejects.toThrow(
			"no permission",
		);
		expect(calls.saved).toEqual(["101"]);
		expect(calls.queued).toEqual([]);
	});

	test("does not fetch recorded, outgoing or repeated messages", async () => {
		const added = page([101, 102, 103, 104]);
		if (added.expired) throw new Error("unreachable");
		added.records[1] = {
			id: "102",
			messages: [{ id: "sent", labelIds: ["SENT"] }],
		};
		added.records[3] = {
			id: "104",
			messages: [{ id: "m103", labelIds: ["INBOX"] }],
		};
		const { calls, deps } = harness([added], {
			findRecordedMessages: async () => ["m101"],
		});
		await syncMailbox(connection, OPTIONS, deps);
		expect(calls.fetched).toEqual(["m103"]);
	});

	test("expired history resets from the profile", async () => {
		const { calls, deps } = harness([{ expired: true }]);
		expect(await syncMailbox(connection, OPTIONS, deps)).toMatchObject({
			baseline: true,
		});
		expect(calls.reset).toEqual([{ historyId: "950" }]);
	});

	test("history that expires mid-run continues from the saved position", async () => {
		const { calls, deps } = harness([page([101], "p2"), { expired: true }]);
		await syncMailbox(connection, OPTIONS, deps);
		expect(calls.saved).toEqual(["101"]);
		expect(calls.reset).toEqual([]);
		expect(calls.queued).toEqual(["conn-1"]);
	});

	test("a mailbox nothing uses moves to the push id without a Gmail call", async () => {
		const { calls, deps, nextPageRead } = harness([page([101])], {
			isMailboxInUse: async () => false,
		});
		expect(await syncMailbox(connection, OPTIONS, deps)).toEqual({
			baseline: false,
			complete: true,
			recorded: 0,
			matched: 0,
		});
		expect(calls.saved).toEqual(["900"]);
		expect(calls.fetched).toEqual([]);
		expect(nextPageRead()).toBe(0);
		expect(calls.profiles).toBe(0);
	});

	test("mail older than a week is not recorded", async () => {
		const { deps } = harness([page([101])], {
			getMessage: async (_connectionId: string, id: string) => ({
				id,
				threadId: id,
				labelIds: ["INBOX"],
				internalDate: String(NOW - 8 * DAY),
			}),
		});
		expect(await syncMailbox(connection, OPTIONS, deps)).toMatchObject({
			complete: true,
			recorded: 0,
		});
	});

	test("an unused mailbox with no known latest id takes it from the profile", async () => {
		const { calls, deps } = harness([], { isMailboxInUse: async () => false });
		await syncMailbox(connection, {}, deps);
		expect(calls.saved).toEqual(["950"]);
	});

	test("over quota while it resets: queues a run instead of failing", async () => {
		const { calls, deps } = harness([{ expired: true }], {
			getProfile: async () => {
				throw new Error("quota");
			},
		});
		expect(await syncMailbox(connection, OPTIONS, deps)).toMatchObject({
			complete: false,
		});
		expect(calls.queued).toEqual(["conn-1"]);
	});
});
