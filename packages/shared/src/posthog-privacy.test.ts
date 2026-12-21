import { describe, expect, test } from "bun:test";
import {
	maskRecordedInput,
	maskRecordingEvents,
	POSTHOG_PRIVACY_CONFIG,
	scrubExceptionPaths,
	stripLinkTargets,
} from "./posthog-privacy";

type Attrs = Record<string, string>;

function matchesSelector(attributes: Attrs, selector: string): boolean {
	return selector.split(",").some((part) => {
		const trimmed = part.trim();
		if (trimmed.startsWith(".")) {
			return (attributes.class ?? "").split(" ").includes(trimmed.slice(1));
		}
		const match = trimmed.match(/^\[([\w-]+)\](?::not\(\[\1="([^"]*)"\]\))?$/);
		if (!match?.[1]) return attributes.tagName === trimmed;
		const name = match[1];
		return name in attributes && attributes[name] !== match[2];
	});
}

function elementInside(ancestors: Attrs[], host?: unknown): Element {
	return {
		nodeType: 1,
		closest: (selector: string) =>
			ancestors.find((attributes) => matchesSelector(attributes, selector)) ??
			null,
		getRootNode: () => ({ host }),
	} as unknown as Element;
}

function withMirror(nodes: Map<number, unknown>, run: () => void) {
	const global = globalThis as { __PosthogExtensions__?: unknown };
	global.__PosthogExtensions__ = {
		rrweb: {
			record: { mirror: { getNode: (id: number) => nodes.get(id) ?? null } },
		},
	};
	try {
		run();
	} finally {
		delete global.__PosthogExtensions__;
	}
}

function text(textContent: string) {
	return { type: 3, textContent };
}

function snapshot(events: unknown[]) {
	return { event: "$snapshot", properties: { $snapshot_data: events } };
}

function fullSnapshot(childNodes: unknown[]) {
	return snapshot([{ type: 2, data: { node: { childNodes } } }]);
}

describe("POSTHOG_PRIVACY_CONFIG", () => {
	test("leaves zone text to the recorder's own classes", () => {
		const { session_recording } = POSTHOG_PRIVACY_CONFIG;
		expect(session_recording).not.toHaveProperty("maskTextFn");
		expect(session_recording.maskTextSelector).toBe(
			'[contenteditable]:not([contenteditable="false"])',
		);
		expect(session_recording.blockSelector.split(", ")).toEqual([
			"img",
			".xterm",
			".cm-editor",
			"diffs-container",
		]);
	});
});

describe("maskRecordingEvents", () => {
	test("drops console log events", () => {
		const mutation = { type: 3, data: { source: 1 } };
		const capture = snapshot([
			{
				type: 6,
				data: {
					plugin: "rrweb/console@1",
					payload: { level: "log", payload: ['"/Users/me/notes"'] },
				},
			},
			mutation,
		]);

		expect(POSTHOG_PRIVACY_CONFIG.enable_recording_console_log).toBe(false);
		expect(maskRecordingEvents(capture)).toEqual(snapshot([mutation]));
	});

	test("masks every attribute value except structural ones", () => {
		const capture = fullSnapshot([
			{
				tagName: "div",
				attributes: {
					"data-value": "/Users/me/project/main.ts",
					id: "my-branch",
					name: "workspace",
					value: "draft",
					title: "my workspace",
					class: "row",
					role: "option",
					"aria-expanded": "false",
					"data-state": "open",
					"data-selected": "true",
				},
			},
		]);

		expect(maskRecordingEvents(capture)).toEqual(
			fullSnapshot([
				{
					tagName: "div",
					attributes: {
						"data-value": "***",
						id: "***",
						name: "***",
						value: "***",
						title: "***",
						class: "row",
						role: "option",
						"aria-expanded": "false",
						"data-state": "open",
						"data-selected": "true",
					},
				},
			]),
		);
	});

	test("keeps what the replay needs to render", () => {
		const capture = fullSnapshot([
			{
				tagName: "link",
				attributes: { rel: "stylesheet", href: "/styles.css" },
			},
			{ tagName: "a", attributes: { href: "https://x.dev/b/main" } },
			{
				tagName: "div",
				attributes: {
					style: "color: red; background: url(https://x.dev/me.png)",
					_cssText: "body { margin: 0 }",
					rr_width: "20px",
				},
			},
		]);

		expect(maskRecordingEvents(capture)).toEqual(
			fullSnapshot([
				{
					tagName: "link",
					attributes: { rel: "stylesheet", href: "/styles.css" },
				},
				{ tagName: "a", attributes: { href: "***" } },
				{
					tagName: "div",
					attributes: {
						style: "color: red; background: none",
						_cssText: "body { margin: 0 }",
						rr_width: "20px",
					},
				},
			]),
		);
	});

	test("does not record image addresses", () => {
		const capture = snapshot([
			{
				type: 3,
				data: {
					source: 0,
					adds: [
						{
							node: {
								tagName: "img",
								attributes: {
									src: "https://github.com/someone.png",
									srcset: "/file-icons/typescript.svg 1x",
								},
							},
						},
					],
				},
			},
		]);

		expect(maskRecordingEvents(capture)).toEqual(
			snapshot([
				{
					type: 3,
					data: {
						source: 0,
						adds: [
							{
								node: {
									tagName: "img",
									attributes: { src: "***", srcset: "***" },
								},
							},
						],
					},
				},
			]),
		);
	});

	test("records input values with a fixed length", () => {
		const capture = snapshot([
			{ type: 3, data: { source: 5, text: "*", isChecked: false } },
			{
				type: 3,
				data: { source: 5, text: "****************", isChecked: false },
			},
		]);

		expect(maskRecordedInput()).toBe("***");
		expect(maskRecordingEvents(capture)).toEqual(
			snapshot([
				{ type: 3, data: { source: 5, text: "***", isChecked: false } },
				{ type: 3, data: { source: 5, text: "***", isChecked: false } },
			]),
		);
	});
	test("keeps labels outside zones and leaves text to the recorder", () => {
		const labelled = (label: string) => ({
			tagName: "button",
			attributes: { "aria-label": label, placeholder: label, alt: label },
		});
		const zone = (attributes: Attrs, label: string, tagName = "div") => ({
			tagName,
			attributes,
			childNodes: [text("**"), { ...labelled(label), isShadow: true }],
		});
		const capture = fullSnapshot([
			text("Create workspace"),
			labelled("Close"),
			zone({ class: "flex ph-mask" }, "main.ts"),
			zone({ class: "ph-no-capture" }, "main.ts"),
			zone({ class: "xterm" }, "main.ts"),
			zone({}, "main.ts", "diffs-container"),
			zone({ contenteditable: "" }, "main.ts"),
			zone({ contenteditable: "false" }, "Read only"),
		]);

		expect(maskRecordingEvents(capture)).toEqual(
			fullSnapshot([
				text("Create workspace"),
				labelled("Close"),
				zone({ class: "flex ph-mask" }, "***"),
				zone({ class: "ph-no-capture" }, "***"),
				zone({ class: "xterm" }, "***"),
				zone({}, "***", "diffs-container"),
				zone({ contenteditable: "" }, "***"),
				zone({ contenteditable: "false" }, "Read only"),
			]),
		);
	});

	test("masks labels in mutations behind zoned hosts and on nodes never seen", () => {
		const OUTSIDE = 1;
		const IN_ZONE = 2;
		const IN_SHADOW = 3;
		const FRAME_DOCUMENT = 4;
		const zoneHost = elementInside([{ class: "ph-no-capture" }]);
		const nodes = new Map<number, unknown>([
			[OUTSIDE, elementInside([])],
			[
				IN_ZONE,
				{ nodeType: 3, parentElement: elementInside([{ class: "ph-mask" }]) },
			],
			[IN_SHADOW, elementInside([], zoneHost)],
			[
				FRAME_DOCUMENT,
				{ nodeType: 9, defaultView: { frameElement: zoneHost } },
			],
		]);
		const mutation = (id: number, label: string) => ({
			adds: [
				{ parentId: id, node: { tagName: "span", attributes: { alt: label } } },
			],
			attributes: [{ id, attributes: { "aria-label": label } }],
		});
		const removedLabel = { id: 10, tagName: "span", attributes: {} };
		const labelOn = (id: number, label: string) => ({
			type: 3,
			data: {
				source: 0,
				attributes: [{ id, attributes: { "aria-label": label } }],
			},
		});
		const capture = snapshot([
			{ type: 3, data: { source: 0, ...mutation(OUTSIDE, "Done") } },
			{ type: 3, data: { source: 0, ...mutation(IN_ZONE, "secret") } },
			{ type: 3, data: { source: 0, ...mutation(IN_SHADOW, "secret") } },
			{ type: 3, data: { source: 0, ...mutation(FRAME_DOCUMENT, "secret") } },
			{ type: 3, data: { source: 0, ...mutation(99, "gone") } },
			{
				type: 3,
				data: { source: 0, adds: [{ parentId: OUTSIDE, node: removedLabel }] },
			},
			labelOn(10, "Local"),
		]);

		withMirror(nodes, () => {
			expect(maskRecordingEvents(capture)).toEqual(
				snapshot([
					{ type: 3, data: { source: 0, ...mutation(OUTSIDE, "Done") } },
					{ type: 3, data: { source: 0, ...mutation(IN_ZONE, "***") } },
					{ type: 3, data: { source: 0, ...mutation(IN_SHADOW, "***") } },
					{ type: 3, data: { source: 0, ...mutation(FRAME_DOCUMENT, "***") } },
					{ type: 3, data: { source: 0, ...mutation(99, "***") } },
					{
						type: 3,
						data: {
							source: 0,
							adds: [{ parentId: OUTSIDE, node: removedLabel }],
						},
					},
					labelOn(10, "Local"),
				]),
			);
		});
	});
});

describe("maskRecordingEvents styles and links", () => {
	test("drops font families from inline styles", () => {
		const capture = fullSnapshot([
			{
				tagName: "div",
				attributes: { style: 'font-family: "My Font"; color: red;' },
			},
		]);

		expect(maskRecordingEvents(capture)).toEqual(
			fullSnapshot([{ tagName: "div", attributes: { style: " color: red;" } }]),
		);
	});

	test("sanitizes style changes sent as objects", () => {
		const capture = snapshot([
			{
				type: 3,
				data: {
					source: 0,
					attributes: [
						{
							attributes: {
								style: {
									"background-image": "url(https://x.dev/me.png)",
									"font-family": "My Font",
									color: ["red", "important"],
									opacity: false,
								},
							},
						},
					],
				},
			},
		]);

		expect(maskRecordingEvents(capture)).toEqual(
			snapshot([
				{
					type: 3,
					data: {
						source: 0,
						attributes: [
							{
								attributes: {
									style: {
										"background-image": "none",
										color: ["red", "important"],
										opacity: false,
									},
								},
							},
						],
					},
				},
			]),
		);
	});

	test("keeps link targets only for stylesheets", () => {
		const capture = fullSnapshot([
			{
				tagName: "link",
				attributes: { rel: "icon", href: "https://x.dev/me" },
			},
		]);

		expect(maskRecordingEvents(capture)).toEqual(
			fullSnapshot([
				{ tagName: "link", attributes: { rel: "icon", href: "***" } },
			]),
		);
	});
});

describe("stripLinkTargets", () => {
	test("removes clicked link addresses from events", () => {
		const capture: { event: string; properties: Record<string, unknown> } = {
			event: "$autocapture",
			properties: {
				$event_type: "click",
				$external_click_url: "https://x.dev/pull/1?scope=token",
				$elements_chain:
					'a.link:attr__href="https://x.dev/pull/1?scope=token"href="https://x.dev/pull/1?scope=token"nth-child="1"nth-of-type="1";div:attr__data-href="#/a"nth-child="2"',
			},
		};

		expect(stripLinkTargets(capture)).toEqual({
			event: "$autocapture",
			properties: {
				$event_type: "click",
				$elements_chain:
					'a.link:nth-child="1"nth-of-type="1";div:attr__data-href="#/a"nth-child="2"',
			},
		});
	});
});

describe("scrubExceptionPaths", () => {
	test("replaces home directories in exception messages and frames", () => {
		const capture = {
			event: "$exception",
			properties: {
				$exception_level: "error",
				$exception_list: [
					{
						type: "Error",
						value: "ENOENT: /Users/jane/notes.md and C:\\Users\\jane\\a.txt",
						stacktrace: {
							type: "raw",
							frames: [
								{
									filename:
										"http://localhost:9045/@fs/Users/jane/repo/src/app.ts",
									lineno: 3,
								},
								{ filename: "file:///home/jane/app/index.js" },
								{
									filename: "file:///C:/Users/jane/app/main.js",
									abs_path: "/Users/jane/app/main.js",
								},
							],
						},
					},
				],
			},
		};

		expect(scrubExceptionPaths(capture)).toEqual({
			event: "$exception",
			properties: {
				$exception_level: "error",
				$exception_list: [
					{
						type: "Error",
						value: "ENOENT: ~/notes.md and ~\\a.txt",
						stacktrace: {
							type: "raw",
							frames: [
								{
									filename: "http://localhost:9045/@fs~/repo/src/app.ts",
									lineno: 3,
								},
								{ filename: "file://~/app/index.js" },
								{
									filename: "file:///~/app/main.js",
									abs_path: "~/app/main.js",
								},
							],
						},
					},
				],
			},
		});
	});
});
