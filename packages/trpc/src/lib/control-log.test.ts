import { expect, test } from "bun:test";
import { controlLogBatch } from "./control-log";

test("a control line is one OTLP record that keeps each value's type and its trace", () => {
	const batch = controlLogBatch({
		event: "wake.failed",
		level: "error",
		fields: {
			"log.source": "control",
			"cloud_workspace.id": "ws-1",
			attempts: 3,
			seconds: 1.5,
			crashed: true,
		},
		environment: "production",
		at: new Date("2026-12-09T00:00:00.000Z"),
		traceId: "0af7651916cd43dd8448eb211c80319c",
	});

	expect(batch.resourceLogs[0]?.scopeLogs[0]?.logRecords[0]).toEqual({
		timeUnixNano: "1796774400000000000",
		severityNumber: 17,
		severityText: "error",
		body: { stringValue: "wake.failed" },
		attributes: [
			{ key: "log.source", value: { stringValue: "control" } },
			{ key: "cloud_workspace.id", value: { stringValue: "ws-1" } },
			{ key: "attempts", value: { intValue: "3" } },
			{ key: "seconds", value: { doubleValue: 1.5 } },
			{ key: "crashed", value: { boolValue: true } },
		],
		traceId: "0af7651916cd43dd8448eb211c80319c",
	});
});
