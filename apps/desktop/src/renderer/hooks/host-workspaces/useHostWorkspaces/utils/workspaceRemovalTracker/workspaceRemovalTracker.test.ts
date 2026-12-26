import { describe, expect, it } from "bun:test";
import {
	createWorkspaceRemovalTracker,
	type RemovalTrackerAnswerRow,
	type RemovalTrackerEvent,
	type RemovalTrackerTimer,
	WORKSPACE_ARCHIVE_GRACE_MS,
	WORKSPACE_REMOVAL_GRACE_MS,
	type WorkspaceRemoval,
	type WorkspaceRemovalTracker,
} from "./workspaceRemovalTracker";

const HOST = { organizationId: "org-1", machineId: "machine-1" };
const OTHER_HOST = { organizationId: "org-2", machineId: "machine-1" };
const OTHER_MACHINE = { organizationId: "org-1", machineId: "machine-2" };

function createFakeTimer() {
	let now = 0;
	let nextId = 0;
	const due = new Map<number, { at: number; callback: () => void }>();
	const timer: RemovalTrackerTimer = {
		setTimeout(callback, delayMs) {
			nextId += 1;
			due.set(nextId, { at: now + delayMs, callback });
			return nextId;
		},
		clearTimeout(handle) {
			due.delete(handle as number);
		},
	};
	const advance = (ms: number) => {
		now += ms;
		for (const [id, entry] of [...due].sort((a, b) => a[1].at - b[1].at)) {
			if (entry.at > now) continue;
			due.delete(id);
			entry.callback();
		}
	};
	return { timer, advance, pendingCount: () => due.size };
}

function setup() {
	const removals: WorkspaceRemoval[] = [];
	const clock = createFakeTimer();
	const tracker = createWorkspaceRemovalTracker({
		onRemoval: (removal) => removals.push(removal),
		timer: clock.timer,
	});
	const passGrace = () => clock.advance(WORKSPACE_ARCHIVE_GRACE_MS);
	return { tracker, removals, clock, passGrace };
}

const live = (id: string): RemovalTrackerAnswerRow => ({
	id,
	archivedAt: null,
	archiveReason: null,
});
const userArchived = (id: string): RemovalTrackerAnswerRow => ({
	id,
	archivedAt: 1_700_000_000_000,
	archiveReason: "user",
});

const deleted: RemovalTrackerEvent = { eventType: "deleted", workspace: null };
const createdLive: RemovalTrackerEvent = {
	eventType: "created",
	workspace: { archivedAt: null, archiveReason: null },
};
const updatedLive: RemovalTrackerEvent = {
	eventType: "updated",
	workspace: { archivedAt: null, archiveReason: null },
};
const updatedArchived: RemovalTrackerEvent = {
	eventType: "updated",
	workspace: { archivedAt: 1_700_000_000_000, archiveReason: "user" },
};

const removed = (
	workspaceId: string,
	organizationId = HOST.organizationId,
): WorkspaceRemoval => ({ workspaceId, organizationId, kind: "removed" });
const archived = (workspaceId: string): WorkspaceRemoval => ({
	workspaceId,
	organizationId: HOST.organizationId,
	kind: "archived",
});

describe("workspaceRemovalTracker", () => {
	describe("a deleted event reports removed after the grace window", () => {
		it.each([
			["before the key has any answer", (_t: WorkspaceRemovalTracker) => {}],
			[
				"for a confirmed id",
				(t: WorkspaceRemovalTracker) => t.applyAnswer(HOST, [live("ws-a")]),
			],
		])("%s", (_name, prepare) => {
			const { tracker, removals, clock } = setup();
			prepare(tracker);
			tracker.applyEvent(HOST, "ws-a", deleted);
			tracker.applyEvent(HOST, "ws-a", deleted);

			clock.advance(WORKSPACE_REMOVAL_GRACE_MS - 1);
			expect(removals).toEqual([]);
			clock.advance(1);
			expect(removals).toEqual([removed("ws-a")]);
		});
	});

	it.each([
		["created", createdLive],
		["updated, not archived", updatedLive],
	])("a %s event inside the window cancels the removal", (_name, revive) => {
		const { tracker, removals, passGrace } = setup();
		tracker.applyAnswer(HOST, [live("ws-a")]);
		tracker.applyEvent(HOST, "ws-a", deleted);
		tracker.applyEvent(HOST, "ws-a", revive);
		passGrace();
		expect(removals).toEqual([]);
	});

	describe("an answer that lacks a confirmed id reports removed after the grace window", () => {
		it.each([
			[
				"one of several drops",
				[live("ws-a"), live("ws-b"), live("ws-c")],
				[live("ws-b"), live("ws-c")],
				[removed("ws-a")],
			],
			[
				"several drop while one remains",
				[live("ws-a"), live("ws-b"), live("ws-c")],
				[live("ws-c")],
				[removed("ws-a"), removed("ws-b")],
			],
			["the only confirmed id drops", [live("ws-a")], [], [removed("ws-a")]],
		])("%s", (_name, first, second, expected) => {
			const { tracker, removals, clock } = setup();
			tracker.applyAnswer(HOST, first);
			tracker.applyAnswer(HOST, second);
			clock.advance(WORKSPACE_REMOVAL_GRACE_MS - 1);
			expect(removals).toEqual([]);
			clock.advance(1);
			expect(removals).toEqual(expected);
		});

		it.each([
			[
				"a created event",
				(t: WorkspaceRemovalTracker) => t.applyEvent(HOST, "ws-a", createdLive),
			],
			[
				"an updated event",
				(t: WorkspaceRemovalTracker) => t.applyEvent(HOST, "ws-a", updatedLive),
			],
			[
				"a live answer that lists it",
				(t: WorkspaceRemovalTracker) =>
					t.applyAnswer(HOST, [live("ws-a"), live("ws-b")]),
			],
		])("%s inside the window cancels the removal", (_name, revive) => {
			const { tracker, removals, clock, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			tracker.applyAnswer(HOST, [live("ws-b")]);
			clock.advance(WORKSPACE_REMOVAL_GRACE_MS - 1);
			revive(tracker);
			passGrace();
			expect(removals).toEqual([]);
		});

		it("ignores an answer that drops every one of two or more confirmed ids, which stay confirmed", () => {
			const { tracker, removals, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			tracker.applyAnswer(HOST, []);
			passGrace();
			expect(removals).toEqual([]);

			tracker.applyAnswer(HOST, [live("ws-a")]);
			passGrace();
			expect(removals).toEqual([removed("ws-b")]);
		});

		it("an ignored answer confirms none of its rows, so alternating answers never remove", () => {
			const { tracker, removals, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			tracker.applyAnswer(HOST, [live("ws-c"), live("ws-d")]);
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			tracker.applyAnswer(HOST, [live("ws-c"), live("ws-d")]);
			passGrace();
			expect(removals).toEqual([]);
		});

		it("an ignored answer still cancels the pending removal of an id it lists", () => {
			const { tracker, removals, clock, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b"), live("ws-c")]);
			tracker.applyAnswer(HOST, [live("ws-b"), live("ws-c")]);
			clock.advance(WORKSPACE_REMOVAL_GRACE_MS - 1);
			tracker.applyAnswer(HOST, [live("ws-a")]);
			passGrace();
			expect(removals).toEqual([]);

			tracker.applyAnswer(HOST, [live("ws-b"), live("ws-c")]);
			passGrace();
			expect(removals).toEqual([removed("ws-a")]);
		});

		describe("an ignored answer that revives an id takes its archived state", () => {
			const dropThenIgnoredAnswer = (
				{ tracker, clock }: ReturnType<typeof setup>,
				row: RemovalTrackerAnswerRow,
			) => {
				tracker.applyAnswer(HOST, [live("ws-b"), live("ws-c")]);
				clock.advance(WORKSPACE_REMOVAL_GRACE_MS - 1);
				tracker.applyAnswer(HOST, [row]);
			};

			it("a live row ends a pending archive, so a later archive reports at 60 s", () => {
				const context = setup();
				const { tracker, removals, clock, passGrace } = context;
				tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b"), live("ws-c")]);
				tracker.applyEvent(HOST, "ws-a", updatedArchived);
				dropThenIgnoredAnswer(context, live("ws-a"));
				passGrace();
				expect(removals).toEqual([]);

				tracker.applyEvent(HOST, "ws-a", updatedArchived);
				clock.advance(WORKSPACE_ARCHIVE_GRACE_MS - 1);
				expect(removals).toEqual([]);
				clock.advance(1);
				expect(removals).toEqual([archived("ws-a")]);
			});

			it("a newly user-archived row reports archived at 60 s", () => {
				const context = setup();
				const { tracker, removals, clock } = context;
				tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b"), live("ws-c")]);
				dropThenIgnoredAnswer(context, userArchived("ws-a"));
				clock.advance(WORKSPACE_ARCHIVE_GRACE_MS - 1);
				expect(removals).toEqual([]);
				clock.advance(1);
				expect(removals).toEqual([archived("ws-a")]);
			});
		});
	});

	describe("an archive waits 60 s, a deletion 5 s", () => {
		it("reports a deletion at 5 s and an archive only at 60 s", () => {
			const { tracker, removals, clock } = setup();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			tracker.applyEvent(HOST, "ws-a", updatedArchived);
			tracker.applyEvent(HOST, "ws-b", deleted);

			clock.advance(5_000);
			expect(removals).toEqual([removed("ws-b")]);
			clock.advance(54_999);
			expect(removals).toEqual([removed("ws-b")]);
			clock.advance(1);
			expect(removals).toEqual([removed("ws-b"), archived("ws-a")]);
		});

		it("an unarchive at 30 s cancels the archive", () => {
			const { tracker, removals, clock } = setup();
			tracker.applyAnswer(HOST, [live("ws-a")]);
			tracker.applyEvent(HOST, "ws-a", updatedArchived);
			clock.advance(30_000);
			tracker.applyEvent(HOST, "ws-a", updatedLive);
			clock.advance(60_000);
			expect(removals).toEqual([]);
		});
	});

	it.each([
		[
			"a deleted event",
			(t: WorkspaceRemovalTracker) => {
				t.applyAnswer(HOST, [live("ws-a")]);
				t.applyEvent(OTHER_MACHINE, "ws-a", deleted);
			},
		],
		[
			"a deleted event before the owner lists it",
			(t: WorkspaceRemovalTracker) => {
				t.applyEvent(OTHER_MACHINE, "ws-a", deleted);
				t.applyAnswer(HOST, [live("ws-a")]);
			},
		],
		[
			"an answer that drops it",
			(t: WorkspaceRemovalTracker) => {
				t.applyAnswer(HOST, [live("ws-a")]);
				t.applyAnswer(OTHER_MACHINE, [live("ws-a"), live("ws-x")]);
				t.applyAnswer(OTHER_MACHINE, [live("ws-x")]);
			},
		],
	])("another machine's %s keeps a listed workspace", (_name, run) => {
		const { tracker, removals, passGrace } = setup();
		run(tracker);
		passGrace();
		expect(removals).toEqual([]);
	});

	describe("two machines list an id and both drop it", () => {
		it.each([
			[
				"answers",
				(t: WorkspaceRemovalTracker, target: typeof HOST, keep: string) =>
					t.applyAnswer(target, [live(keep)]),
			],
			[
				"deleted events",
				(t: WorkspaceRemovalTracker, target: typeof HOST, _keep: string) =>
					t.applyEvent(target, "ws-x", deleted),
			],
		])("by %s: the last drop reports removed after the window", (_name, drop) => {
			const { tracker, removals, clock, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-x"), live("ws-a")]);
			tracker.applyAnswer(OTHER_MACHINE, [live("ws-x"), live("ws-b")]);

			drop(tracker, HOST, "ws-a");
			passGrace();
			expect(removals).toEqual([]);

			drop(tracker, OTHER_MACHINE, "ws-b");
			clock.advance(WORKSPACE_REMOVAL_GRACE_MS - 1);
			expect(removals).toEqual([]);
			clock.advance(1);
			expect(removals).toEqual([removed("ws-x")]);
		});
	});

	it("leaves a pending deleted timer to the window unless an answer lists the id", () => {
		const { tracker, removals, passGrace } = setup();
		tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b"), live("ws-c")]);
		tracker.applyEvent(HOST, "ws-a", deleted);
		tracker.applyEvent(HOST, "ws-b", deleted);

		tracker.applyAnswer(HOST, [live("ws-b"), live("ws-c")]);
		expect(removals).toEqual([]);

		passGrace();
		expect(removals).toEqual([removed("ws-a")]);
	});

	describe("a confirmed id that turns user-archived reports archived after the window", () => {
		it.each([
			[
				"by repeated updated events",
				(t: WorkspaceRemovalTracker) => {
					t.applyEvent(HOST, "ws-a", updatedArchived);
					t.applyEvent(HOST, "ws-a", updatedArchived);
				},
			],
			[
				"by an answer",
				(t: WorkspaceRemovalTracker) =>
					t.applyAnswer(HOST, [userArchived("ws-a"), live("ws-b")]),
			],
			[
				"by an answer that revives a pending deletion",
				(t: WorkspaceRemovalTracker) => {
					t.applyEvent(HOST, "ws-a", deleted);
					t.applyAnswer(HOST, [userArchived("ws-a"), live("ws-b")]);
				},
			],
		])("%s", (_name, archive) => {
			const { tracker, removals, clock } = setup();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			archive(tracker);

			clock.advance(WORKSPACE_ARCHIVE_GRACE_MS - 1);
			expect(removals).toEqual([]);
			clock.advance(1);
			expect(removals).toEqual([archived("ws-a")]);
		});

		it.each([
			[
				"an event unarchive cancels an event archive",
				(t: WorkspaceRemovalTracker) => {
					t.applyEvent(HOST, "ws-a", updatedArchived);
					t.applyEvent(HOST, "ws-a", updatedLive);
				},
				[],
			],
			[
				"an answer unarchive cancels an answer archive",
				(t: WorkspaceRemovalTracker) => {
					t.applyAnswer(HOST, [userArchived("ws-a")]);
					t.applyAnswer(HOST, [live("ws-a")]);
				},
				[],
			],
			[
				"a live answer cancels an event archive",
				(t: WorkspaceRemovalTracker) => {
					t.applyEvent(HOST, "ws-a", updatedArchived);
					t.applyAnswer(HOST, [live("ws-a")]);
				},
				[],
			],
		])("%s", (_name, run, expected) => {
			const { tracker, removals, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-a")]);
			run(tracker);
			passGrace();
			expect(removals).toEqual(expected);
		});

		it.each([
			[
				"by an event",
				(t: WorkspaceRemovalTracker) =>
					t.applyEvent(HOST, "ws-a", updatedArchived),
			],
			[
				"by an answer",
				(t: WorkspaceRemovalTracker) =>
					t.applyAnswer(HOST, [userArchived("ws-a"), live("ws-b")]),
			],
		])("an id the snapshot showed live and first seen archived %s reports archived", (_name, archive) => {
			const { tracker, removals, clock } = setup();
			tracker.applySnapshot(HOST, [live("ws-a"), live("ws-b")]);
			archive(tracker);

			clock.advance(WORKSPACE_ARCHIVE_GRACE_MS - 1);
			expect(removals).toEqual([]);
			clock.advance(1);
			expect(removals).toEqual([archived("ws-a")]);
		});

		it("an answer that still shows it archived keeps the event archive's deadline", () => {
			const { tracker, removals, clock } = setup();
			tracker.applyAnswer(HOST, [live("ws-a")]);
			tracker.applyEvent(HOST, "ws-a", updatedArchived);
			clock.advance(30_000);
			tracker.applyAnswer(HOST, [userArchived("ws-a")]);
			clock.advance(WORKSPACE_ARCHIVE_GRACE_MS - 30_000 - 1);
			expect(removals).toEqual([]);
			clock.advance(1);
			expect(removals).toEqual([archived("ws-a")]);
		});

		describe("an answer drops an archiving id, then lists it still archived inside the removal window", () => {
			const dropAndReappear = (
				{ tracker, clock, removals }: ReturnType<typeof setup>,
				dropAtMs: number,
			) => {
				tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
				tracker.applyEvent(HOST, "ws-a", updatedArchived);
				clock.advance(dropAtMs);
				tracker.applyAnswer(HOST, [live("ws-b")]);
				clock.advance(WORKSPACE_REMOVAL_GRACE_MS - 1);
				expect(removals).toEqual([]);
				tracker.applyAnswer(HOST, [userArchived("ws-a"), live("ws-b")]);
				return dropAtMs + WORKSPACE_REMOVAL_GRACE_MS - 1;
			};

			it("reports archived at the original deadline", () => {
				const context = setup();
				const { removals, clock, passGrace } = context;
				const reappearedAtMs = dropAndReappear(context, 30_000);
				clock.advance(WORKSPACE_ARCHIVE_GRACE_MS - reappearedAtMs - 1);
				expect(removals).toEqual([]);
				clock.advance(1);
				expect(removals).toEqual([archived("ws-a")]);
				passGrace();
				expect(removals).toEqual([archived("ws-a")]);
			});

			it("reports archived at once when the deadline passed during the window", () => {
				const context = setup();
				const { removals, passGrace } = context;
				dropAndReappear(context, WORKSPACE_ARCHIVE_GRACE_MS - 2_000);
				expect(removals).toEqual([archived("ws-a")]);
				passGrace();
				expect(removals).toEqual([archived("ws-a")]);
			});
		});
	});

	describe("reports once per lifecycle, and again after a revive", () => {
		it("removed, revived by an event, removed again", () => {
			const { tracker, removals, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-a")]);
			tracker.applyAnswer(HOST, []);
			tracker.applyEvent(HOST, "ws-a", deleted);
			passGrace();
			expect(removals).toEqual([removed("ws-a")]);

			tracker.applyEvent(HOST, "ws-a", createdLive);
			tracker.applyEvent(HOST, "ws-a", deleted);
			passGrace();
			expect(removals).toEqual([removed("ws-a"), removed("ws-a")]);
		});

		it("removed, confirmed again by an answer, removed again", () => {
			const { tracker, removals, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			tracker.applyAnswer(HOST, [live("ws-b")]);
			passGrace();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			tracker.applyAnswer(HOST, [live("ws-b")]);
			passGrace();
			expect(removals).toEqual([removed("ws-a"), removed("ws-a")]);
		});

		it("archived, unarchived, archived again; a deletion after an archive still reports removed", () => {
			const { tracker, removals, passGrace } = setup();
			tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
			tracker.applyEvent(HOST, "ws-a", updatedArchived);
			passGrace();
			tracker.applyAnswer(HOST, [userArchived("ws-a"), live("ws-b")]);
			tracker.applyEvent(HOST, "ws-a", updatedArchived);
			passGrace();
			expect(removals).toEqual([archived("ws-a")]);

			tracker.applyEvent(HOST, "ws-a", updatedLive);
			tracker.applyEvent(HOST, "ws-a", updatedArchived);
			passGrace();
			tracker.applyEvent(HOST, "ws-a", deleted);
			passGrace();
			expect(removals).toEqual([
				archived("ws-a"),
				archived("ws-a"),
				removed("ws-a"),
			]);
		});
	});

	it("tracks the same id under two keys separately", () => {
		const { tracker, removals, passGrace } = setup();
		tracker.applyAnswer(HOST, [live("ws-a")]);
		tracker.applyAnswer(OTHER_HOST, [live("ws-a")]);
		tracker.applyEvent(HOST, "ws-a", deleted);
		tracker.applyAnswer(OTHER_HOST, [live("ws-a")]);
		passGrace();
		expect(removals).toEqual([removed("ws-a")]);

		tracker.applyAnswer(OTHER_HOST, []);
		passGrace();
		expect(removals).toEqual([
			removed("ws-a"),
			removed("ws-a", OTHER_HOST.organizationId),
		]);
	});

	it("dispose cancels every pending grace timer and drops all state", () => {
		const { tracker, removals, clock, passGrace } = setup();
		tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
		tracker.applyEvent(HOST, "ws-a", deleted);
		tracker.applyEvent(HOST, "ws-b", updatedArchived);
		tracker.dispose();
		expect(clock.pendingCount()).toBe(0);
		passGrace();

		tracker.applyAnswer(HOST, []);
		expect(removals).toEqual([]);
	});

	it.each([
		[
			"an optimistic id never confirmed, then an answer without it",
			(t: WorkspaceRemovalTracker) => {
				t.applyAnswer(HOST, [live("ws-a")]);
				t.applyAnswer(HOST, [live("ws-a")]);
			},
		],
		[
			"a key that stops receiving input after an org switch or host churn",
			(t: WorkspaceRemovalTracker) => {
				t.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
				t.applyAnswer(OTHER_HOST, [live("ws-c")]);
			},
		],
		[
			"an updated event that changes only name, branch or tags",
			(t: WorkspaceRemovalTracker) => {
				t.applyAnswer(HOST, [live("ws-a")]);
				t.applyEvent(HOST, "ws-a", updatedLive);
				t.applyEvent(HOST, "ws-a", { eventType: "updated", workspace: {} });
			},
		],
		[
			"an id first seen already user-archived",
			(t: WorkspaceRemovalTracker) => {
				t.applyAnswer(HOST, [userArchived("ws-a"), live("ws-b")]);
				t.applyAnswer(HOST, [userArchived("ws-a"), live("ws-b")]);
			},
		],
		[
			"an id first seen user-archived that the snapshot did not show live",
			(t: WorkspaceRemovalTracker) => {
				t.applySnapshot(HOST, [userArchived("ws-a"), live("ws-b")]);
				t.applyEvent(HOST, "ws-a", updatedArchived);
			},
		],
		[
			"an id only in the snapshot that the first answer does not list",
			(t: WorkspaceRemovalTracker) => {
				t.applySnapshot(HOST, [live("ws-a"), live("ws-b")]);
				t.applyAnswer(HOST, [live("ws-b")]);
			},
		],
	])("reports nothing for %s", (_name, run) => {
		const { tracker, removals, passGrace } = setup();
		run(tracker);
		passGrace();
		passGrace();
		expect(removals).toEqual([]);
	});
});
