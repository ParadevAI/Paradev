import { describe, expect, it } from "bun:test";
import {
	applySessionUpdate,
	EMPTY_LIVE,
	EMPTY_STREAM,
	fromBootstrap,
	type LiveTurn,
} from "@superset/chats-sync";
import { bootstrap } from "@superset/chats-sync/test-fixtures";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkingRow } from "./WorkingRow";

const STATE = fromBootstrap(bootstrap());

const TURN: LiveTurn = {
	devId: "m-trip",
	groupId: "g-trip",
	turnId: "t1",
	parentTurnId: null,
	phase: "running",
	since: 0,
	stream: applySessionUpdate({ ...EMPTY_STREAM, inTurn: true }, "t1", {
		sessionUpdate: "tool_call",
		toolCallId: "c1",
		title: "Read flights.csv",
		kind: "read",
		status: "in_progress",
	}),
};

const row = (showsWork: boolean, onStop?: () => Promise<void>) =>
	renderToStaticMarkup(
		<WorkingRow
			state={STATE}
			live={{ ...EMPTY_LIVE, active: [TURN] }}
			turn={TURN}
			isGroup={false}
			showsWork={showsWork}
			onStop={onStop}
		/>,
	);

describe("WorkingRow", () => {
	it("shows a chat member only that the Dev is working, not its tool calls", () => {
		const markup = row(false);
		expect(markup).toContain("Trip is working…");
		expect(markup).not.toContain("flights.csv");
	});

	it("offers a chat member a Stop button for the Dev, only when it can be stopped", () => {
		expect(row(false, async () => {})).toContain('aria-label="Stop Trip"');
		expect(row(false)).not.toContain("Stop Trip");
	});

	it("shows the Dev's owner with the debug view its tool calls", () => {
		const markup = row(true);
		expect(markup).toContain("flights.csv");
		expect(markup).not.toContain("Trip is working…");
	});
});
