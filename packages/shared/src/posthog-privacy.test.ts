import { describe, expect, test } from "bun:test";
import {
	maskRecordedInput,
	maskRecordedText,
	maskRecordingEvents,
	POSTHOG_PRIVACY_CONFIG,
	scrubExceptionPaths,
	stripLinkTargets,
} from "./posthog-privacy";

type Attrs = Record<string, string>;

function matchesSelector(attributes: Attrs, selector: string): boolean {
	return selector.split(",").some((part) => {
		const match = part
			.trim()
			.match(/^\[([\w-]+)\](?::not\(\[\1="([^"]*)"\]\))?$/);
		if (!match?.[1]) return false;
		const name = match[1];
		const excluded = match[2];
		return name in attributes && attributes[name] !== excluded;
	});
}

function elementInside(
	ancestors: Attrs[],
	root: { host?: unknown } = {},
): HTMLElement {
	return {
		nodeType: 1,
		closest: (selector: string) =>
			ancestors.find((attributes) => matchesSelector(attributes, selector)) ??
			null,
		getRootNode: () => root,
	} as unknown as HTMLElement;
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

describe("maskRecordedText", () => {
	test("keeps text outside mask zones", () => {
		expect(
			maskRecordedText("New workspace", elementInside([{ class: "row" }])),
		).toBe("New workspace");
	});

	test("masks text in mask zones, contenteditables and shadow roots in them", () => {
		const zone = elementInside([{ "data-ph-mask": "" }]);
		expect(maskRecordedText("fix login bug", zone)).toBe("*** ***** ***");
		expect(
			maskRecordedText("draft", elementInside([{ contenteditable: "true" }])),
		).toBe("*****");
		expect(
			maskRecordedText(
				"main.ts",
				elementInside([{ contenteditable: "false" }], { host: zone }),
			),
		).toBe("*******");
		expect(maskRecordedText("main")).toBe("****");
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

		expect(POSTHOG_PRIVACY_CONFIG.session_recording.blockSelector).toBe("img");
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
	test("keeps snapshot text and labels outside mask zones only", () => {
		const labelled = (label: string) => ({
			tagName: "button",
			attributes: { "aria-label": label, placeholder: label, alt: label },
		});
		const capture = fullSnapshot([
			text("Create workspace"),
			labelled("Close"),
			{
				tagName: "div",
				attributes: { "data-ph-mask": "" },
				childNodes: [
					text("my secret"),
					labelled("main.ts"),
					{ tagName: "style", childNodes: [text("a { color: red }")] },
				],
			},
			{
				tagName: "div",
				attributes: { contenteditable: "" },
				childNodes: [text("draft")],
			},
			{
				tagName: "div",
				attributes: { contenteditable: "false" },
				childNodes: [text("Read only")],
			},
			{
				tagName: "div",
				attributes: { class: "flex ph-no-capture" },
				childNodes: [text("output")],
			},
		]);

		expect(maskRecordingEvents(capture)).toEqual(
			fullSnapshot([
				text("Create workspace"),
				labelled("Close"),
				{
					tagName: "div",
					attributes: { "data-ph-mask": "" },
					childNodes: [
						text("** ******"),
						labelled("***"),
						{ tagName: "style", childNodes: [text("a { color: red }")] },
					],
				},
				{
					tagName: "div",
					attributes: { contenteditable: "" },
					childNodes: [text("*****")],
				},
				{
					tagName: "div",
					attributes: { contenteditable: "false" },
					childNodes: [text("Read only")],
				},
				{
					tagName: "div",
					attributes: { class: "flex ph-no-capture" },
					childNodes: [text("******")],
				},
			]),
		);
	});

	test("masks mutations in mask zones and on nodes never seen", () => {
		const OUTSIDE = 1;
		const INSIDE = 2;
		const nodes = new Map<number, unknown>([
			[OUTSIDE, elementInside([])],
			[
				INSIDE,
				{ nodeType: 3, parentElement: elementInside([{ "data-ph-mask": "" }]) },
			],
		]);
		const mutation = (id: number | undefined, value: string) => ({
			adds: [{ parentId: id, node: text(value) }],
			texts: [{ id, value }],
			attributes: [{ id, attributes: { "aria-label": value } }],
		});
		const removedLabel = { id: 10, type: 3, textContent: "Worktree" };
		const capture = snapshot([
			{ type: 3, data: { source: 0, ...mutation(OUTSIDE, "Done") } },
			{ type: 3, data: { source: 0, ...mutation(INSIDE, "secret") } },
			{ type: 3, data: { source: 0, ...mutation(99, "gone") } },
			{
				type: 3,
				data: { source: 0, adds: [{ parentId: OUTSIDE, node: removedLabel }] },
			},
			{ type: 3, data: { source: 0, texts: [{ id: 10, value: "Local" }] } },
		]);
		const global = globalThis as { __PosthogExtensions__?: unknown };
		global.__PosthogExtensions__ = {
			rrweb: {
				record: { mirror: { getNode: (id: number) => nodes.get(id) ?? null } },
			},
		};
		try {
			expect(maskRecordingEvents(capture)).toEqual(
				snapshot([
					{ type: 3, data: { source: 0, ...mutation(OUTSIDE, "Done") } },
					{
						type: 3,
						data: {
							source: 0,
							adds: [{ parentId: INSIDE, node: text("******") }],
							texts: [{ id: INSIDE, value: "******" }],
							attributes: [{ id: INSIDE, attributes: { "aria-label": "***" } }],
						},
					},
					{
						type: 3,
						data: {
							source: 0,
							adds: [{ parentId: 99, node: text("****") }],
							texts: [{ id: 99, value: "****" }],
							attributes: [{ id: 99, attributes: { "aria-label": "***" } }],
						},
					},
					{
						type: 3,
						data: {
							source: 0,
							adds: [{ parentId: OUTSIDE, node: removedLabel }],
						},
					},
					{ type: 3, data: { source: 0, texts: [{ id: 10, value: "Local" }] } },
				]),
			);
		} finally {
			delete global.__PosthogExtensions__;
		}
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
