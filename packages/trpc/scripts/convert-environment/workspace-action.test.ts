import { expect, test } from "bun:test";
import {
	decideWorkspaceAction,
	type WorkspaceActionInput,
} from "./workspace-action";

const BOX = { status: "stopped", persistent: true, asleepMs: 7_200_000 };
const MOVABLE: WorkspaceActionInput = {
	status: "asleep",
	version: 1,
	region: "sfo1",
	environmentArchived: false,
	box: BOX,
};

test.each([
	[{}, "MOVE"],
	[{ version: 2 }, "SKIP"],
	[{ status: "awake" }, "REFUSE"],
	[{ region: "iad1" }, "REFUSE"],
	[{ environmentArchived: true }, "REFUSE"],
	[{ box: null }, "REFUSE"],
	[{ box: { ...BOX, persistent: false } }, "REFUSE"],
	[{ box: { ...BOX, status: "running" } }, "REFUSE"],
	[{ box: { ...BOX, asleepMs: 1_800_000 } }, "SKIP"],
] as [
	Partial<WorkspaceActionInput>,
	"MOVE" | "SKIP" | "REFUSE",
][])("%o → %s", (change, kind) => {
	expect(decideWorkspaceAction({ ...MOVABLE, ...change }).kind).toBe(kind);
});
