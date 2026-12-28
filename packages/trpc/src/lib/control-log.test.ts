import { expect, test } from "bun:test";
import { controlLogEvent } from "./control-log";

test("a control line has the field names of an OTLP log record, with each value's type and its trace", () => {
	expect(
		controlLogEvent({
			event: "wake.failed",
			level: "error",
			fields: {
				"log.source": "control",
				"cloud_workspace.id": "ws-1",
				attempts: 3,
				crashed: true,
			},
			environment: "production",
			at: new Date("2026-12-09T00:00:00.000Z"),
			traceId: "0af7651916cd43dd8448eb211c80319c",
		}),
	).toEqual({
		_time: "2026-12-09T00:00:00.000Z",
		body: "wake.failed",
		severity: "error",
		severity_text: "error",
		severity_number: 17,
		"service.name": "api",
		"resource.deployment.environment": "production",
		trace_id: "0af7651916cd43dd8448eb211c80319c",
		"attributes.log.source": "control",
		"attributes.cloud_workspace.id": "ws-1",
		"attributes.attempts": 3,
		"attributes.crashed": true,
	});
});
