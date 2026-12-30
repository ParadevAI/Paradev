import { afterEach, describe, expect, spyOn, test } from "bun:test";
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
		properties: { $snapshot_data: [] },
	} as CaptureResult;
}

function exceptionEvent(): CaptureResult {
	return {
		uuid: "2",
		event: "$exception",
		properties: { $exception_list: [{ value: "failed" }] },
	} as CaptureResult;
}

const REPO_ROOT = Bun.fileURLToPath(
	new URL("../../../../../", import.meta.url),
);
const DASHBOARD = "apps/desktop/src/renderer/routes/_authenticated/_dashboard";
const AUTHENTICATED = "apps/desktop/src/renderer/routes/_authenticated";
const CHAT = `${DASHBOARD}/workspace/$workspaceId/hooks/usePaneRegistry/components/ChatSession/components`;
const THREADS = `${DASHBOARD}/chats/$chatId/components/ChatScreen/components/ThreadsHeader/components`;
const MASKED_ZONES = [
	`${CHAT}/Transcript/Transcript.tsx`,
	`${CHAT}/WorkDrawer/components/QueuedPromptRow/QueuedPromptRow.tsx`,
	`${CHAT}/WorkDrawer/components/QueuedPromptRow/components/PromptPreview/PromptPreview.tsx`,
	`${DASHBOARD}/chats/$chatId/components/ChatThread/ChatThread.tsx`,
	`${DASHBOARD}/chats/$chatId/components/TurnBlocks/TurnBlocks.tsx`,
	`${DASHBOARD}/chats/$chatId/components/EventRow/EventRow.tsx`,
	`${THREADS}/ThreadTabs/components/ThreadTab/ThreadTab.tsx`,
	`${THREADS}/ThreadListButton/components/ThreadRow/ThreadRow.tsx`,
	`${DASHBOARD}/chats/components/ChatsSidebar/components/ChatListRow/ChatListRow.tsx`,
	`${DASHBOARD}/automations/runs/components/RunPayloadPanel/RunPayloadPanel.tsx`,
];
const BLOCKED_ZONES = [
	`${DASHBOARD}/workspace/$workspaceId/hooks/usePaneRegistry/components/FilePane/registry/views/MarkdownPreviewView/MarkdownPreviewView.tsx`,
	`${AUTHENTICATED}/components/EnvironmentView/components/EnvironmentVariables/components/EnvironmentVariablesList/components/SecretRow/SecretRow.tsx`,
	`${AUTHENTICATED}/components/CloudOnboardingModal/components/AgentAccountStep/components/DeviceCodePanel/DeviceCodePanel.tsx`,
	`${AUTHENTICATED}/components/AgentAccounts/components/ChatgptSignInDialog/ChatgptSignInDialog.tsx`,
	"apps/web/src/app/cli/auth/code/components/CliAuthCodeDisplay/CliAuthCodeDisplay.tsx",
];

async function filesWithout(
	files: string[],
	className: string,
): Promise<string[]> {
	const texts = await Promise.all(
		files.map((file) => Bun.file(`${REPO_ROOT}${file}`).text()),
	);
	return files.filter((_, index) => !texts[index]?.includes(className));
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

	test("with usage data on, sends events and records sessions", () => {
		const config = createPostHogConfig(true);

		expect(config.opt_out_capturing_by_default).toBe(false);
		expect(config.disable_session_recording).toBe(false);
		expect(config.advanced_disable_flags).toBeUndefined();
		expect(runBeforeSend(config, snapshotEvent())).not.toBeNull();
	});

	test("every recording zone keeps its selector or class", async () => {
		const recording = createPostHogConfig(true).session_recording;

		expect(recording?.blockSelector?.split(", ")).toEqual([
			"img",
			".xterm",
			".cm-editor",
			"diffs-container",
		]);
		expect(recording?.maskTextSelector).toBe(
			'[contenteditable]:not([contenteditable="false"])',
		);
		expect(await filesWithout(MASKED_ZONES, "ph-mask")).toEqual([]);
		expect(await filesWithout(BLOCKED_ZONES, "ph-no-capture")).toEqual([]);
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
