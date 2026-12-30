import { expect, test } from "bun:test";
import { chatOpenFrom } from "./timing-log";

const LOG = ` LOG  [chat-timing] rows live rows=9 drawn at=900 +10ms
 LOG  [chat-timing] read #1 chatHistory.newestOfWorkspace sent at=1002
 LOG  [chat-timing] screen opened=1000 committed at=1010 +10ms
 LOG  [chat-timing] read #2 cloudWorkspace.access wake sent at=1020
 LOG  [chat-timing] read #1 chatHistory.newestOfWorkspace headers status=200 length=? at=1100
 LOG  [chat-timing] read #1 chatHistory.newestOfWorkspace body chars=500 at=1110
 LOG  [chat-timing] events parsed items=20 at=1120
 LOG  [PostHog] capture {"event":"x"}
 LOG  [chat-timing] send gate session=a conn=connecting status=loading hostReady=false held=true pending=0 committed at=1200
 LOG  [chat-timing] rows stored rows=6 drawn at=1250 +250ms
 LOG  [chat-timing] read #3 getSession sent at=1260
 LOG  [chat-timing] read #3 getSession headers status=410 length=0 at=1270
 LOG  [chat-timing] read #3 getSession body chars=0 at=1271
 LOG  [chat-timing] wait over seed ms=250 at=1521
 LOG  [chat-timing] read #2 cloudWorkspace.access wake headers status=200 length=9 at=7000
 LOG  [chat-timing] read #2 cloudWorkspace.access wake body chars=9 at=7020
 LOG  [chat-timing] send gate session=a conn=closed status=loading hostReady=true held=true pending=0 committed at=7100
 LOG  [chat-timing] send gate session=a conn=open status=ready hostReady=true held=true pending=0 committed at=7200
 LOG  [chat-timing] send gate session=a conn=open status=ready hostReady=true held=false pending=0 committed at=7300`;

test("reads one chat open's milestones, reads and waits from a Metro log", () => {
	expect(chatOpenFrom(LOG)).toMatchObject({
		storedParsed: 120,
		addressKnown: 200,
		firstRows: 250,
		firstRowsFrom: "stored",
		answersBeforeRows: 1,
		charsBeforeRows: 500,
		boxAnswers: 6100,
		seedReady: 6200,
		streamOpen: 6200,
		canPrompt: 6300,
		wakeMs: 6000,
		storedReads: { count: 1, refused: 0, chars: 500, spanMs: 108 },
		hostReads: { count: 1, refused: 1, chars: 0, spanMs: 11 },
		waits: [{ owner: "seed", ms: 250, at: 521 }],
	});
});
