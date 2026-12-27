import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { POSTHOG_PRIVACY_CONFIG } from "@superset/shared/posthog-privacy";
import type { CaptureResult } from "posthog-js";
import posthogFull from "posthog-js/dist/module.full.no-external";
import { createPostHogConfig } from "./posthog";
import { setTelemetryEnabled } from "./telemetry";

type BeforeSend = (event: CaptureResult | null) => CaptureResult | null;

function runBeforeSend(
	config: ReturnType<typeof createPostHogConfig>,
	event: CaptureResult,
): CaptureResult | null {
	let current: CaptureResult | null = event;
	for (const step of config.before_send as BeforeSend[]) {
		current = step(current);
		if (!current) return null;
	}
	return current;
}

function snapshotEvent(): CaptureResult {
	return {
		uuid: "1",
		event: "$snapshot",
		properties: {
			$snapshot_data: [
				{ type: 6, data: { plugin: "rrweb/console@1" } },
				{
					type: 2,
					data: { node: { tagName: "a", attributes: { title: "secret" } } },
				},
			],
		},
	} as CaptureResult;
}

function exceptionEvent(): CaptureResult {
	return {
		uuid: "2",
		event: "$exception",
		properties: {
			$exception_list: [{ value: "failed at /Users/alice/project" }],
		},
	} as CaptureResult;
}

afterEach(() => setTelemetryEnabled(true));

describe("createPostHogConfig", () => {
	test("tab shortcuts keep the measurement fields without workspace or profile metadata", () => {
		const properties = {
			token: "phc_test",
			distinct_id: "user-1",
			app_name: "desktop",
			app_version: "2.0.0",
			platform: "MacIntel",
			surface: "v2",
			action: "new_terminal",
			focused_pane: "chat",
			is_default: false,
		};
		const url = "app://desktop/#/workspace/private";
		const event = {
			event: "workspace_tab_shortcut_used",
			uuid: "shortcut",
			timestamp: new Date("2026-12-31T12:00:00Z"),
		};
		const result = runBeforeSend(createPostHogConfig(true), {
			...event,
			properties: {
				...properties,
				$current_url: url,
				$pathname: "/workspace/private",
				$referrer: url,
				$session_id: "session",
				$set_once: { $initial_current_url: url },
			},
			$set: { $current_url: url },
			$set_once: { $initial_current_url: url },
		});
		expect(result).toEqual({ ...event, properties });
	});

	test("shortcut filtering leaves other analytics events alone", () => {
		const event = {
			uuid: "other",
			event: "desktop_opened",
			properties: { $pathname: "/home" },
		};
		expect(runBeforeSend(createPostHogConfig(true), event)).toEqual(event);
	});

	test("with usage data on, carries the recording masking options", () => {
		const config = createPostHogConfig(true);

		expect(config).toMatchObject(POSTHOG_PRIVACY_CONFIG);
		expect(config.opt_out_capturing_by_default).toBe(false);
		expect(config.disable_session_recording).toBe(false);
		expect(config.advanced_disable_flags).toBeUndefined();

		const snapshot = runBeforeSend(config, snapshotEvent());
		expect(snapshot?.properties.$snapshot_data).toEqual([
			{
				type: 2,
				data: { node: { tagName: "a", attributes: { title: "***" } } },
			},
		]);
		const exception = runBeforeSend(config, exceptionEvent());
		expect(exception?.properties.$exception_list).toEqual([
			{ value: "failed at ~/project" },
		]);
	});

	test("with usage data off, drops every event", () => {
		setTelemetryEnabled(false);
		const config = createPostHogConfig(false);

		expect(config.opt_out_capturing_by_default).toBe(true);
		expect(config.disable_session_recording).toBe(true);
		expect(config.capture_exceptions).toBe(false);
		expect(config.advanced_disable_flags).toBe(true);
		expect(runBeforeSend(config, snapshotEvent())).toBeNull();
		expect(runBeforeSend(config, exceptionEvent())).toBeNull();
	});

	test("turning usage data off after init drops events", () => {
		const config = createPostHogConfig(true);
		setTelemetryEnabled(false);

		expect(runBeforeSend(config, snapshotEvent())).toBeNull();
		expect(runBeforeSend(config, exceptionEvent())).toBeNull();
	});

	test("a PostHog instance started with usage data off sends nothing", () => {
		setTelemetryEnabled(false);
		const fetchSpy = spyOn(globalThis, "fetch");
		const captured: string[] = [];
		const instance = posthogFull.init(
			"phc_test",
			{
				...createPostHogConfig(false),
				api_host: "http://127.0.0.1:9",
				persistence: "memory",
			},
			"usage-data-off",
		);
		instance?.on("eventCaptured", (event) => captured.push(event.event));

		instance?.capture("test_event");
		instance?.captureException(new Error("failed"));

		expect(instance?.has_opted_out_capturing()).toBe(true);
		expect(captured).toEqual([]);
		expect(fetchSpy).not.toHaveBeenCalled();
		fetchSpy.mockRestore();
	});
});
