import {
	applySessionUpdate,
	EMPTY_LIVE,
	EMPTY_STREAM,
	fromBootstrap,
	type LiveTurn,
	type LiveTurns,
} from "@superset/chats-sync";
import { bootstrap } from "@superset/chats-sync/test-fixtures";

export const STATE = fromBootstrap(bootstrap());

export const WAKING: LiveTurn = {
	devId: "m-trip",
	groupId: "g-trip",
	turnId: null,
	parentTurnId: null,
	phase: "waking",
	since: 0,
	stream: EMPTY_STREAM,
};

export const RUNNING: LiveTurn = {
	...WAKING,
	turnId: "t1",
	phase: "running",
	stream: applySessionUpdate({ ...EMPTY_STREAM, inTurn: true }, "t1", {
		sessionUpdate: "tool_call",
		toolCallId: "c1",
		title: "Read flights.csv",
		kind: "read",
		status: "in_progress",
	}),
};

export const liveWith = (turn: LiveTurn): LiveTurns => ({
	...EMPTY_LIVE,
	active: [turn],
});
