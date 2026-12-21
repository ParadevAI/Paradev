export const RECORDING_UNMASK_ATTRIBUTE = "data-ph-unmask";

export const recordingUnmaskProps = {
	[RECORDING_UNMASK_ATTRIBUTE]: "",
} as const;

export const RECORDING_MASK_ATTRIBUTE = "data-ph-mask";

export const recordingMaskProps = {
	[RECORDING_MASK_ATTRIBUTE]: "",
} as const;

const RECORDING_PRIVACY_SELECTOR = `[${RECORDING_UNMASK_ATTRIBUTE}], [${RECORDING_MASK_ATTRIBUTE}]`;

const MASKED_VALUE = "***";

const KEPT_VALUES = new Set(["", "true", "false"]);

const KEPT_ATTRIBUTES = new Set([
	"class",
	"style",
	"role",
	"type",
	"tabindex",
	"dir",
	"lang",
	"rel",
	"media",
	"as",
	"crossorigin",
	"charset",
	"width",
	"height",
	"cols",
	"rows",
	"colspan",
	"rowspan",
	"span",
	"hidden",
	"disabled",
	"checked",
	"selected",
	"readonly",
	"required",
	"multiple",
	"open",
	"draggable",
	"contenteditable",
	"spellcheck",
	"autocomplete",
	"autocapitalize",
	"autocorrect",
	"inputmode",
	"translate",
	"xmlns",
	"xmlns:xlink",
	"version",
	"viewBox",
	"preserveAspectRatio",
	"focusable",
	"d",
	"x",
	"y",
	"x1",
	"x2",
	"y1",
	"y2",
	"cx",
	"cy",
	"r",
	"rx",
	"ry",
	"points",
	"pathLength",
	"transform",
	"offset",
	"opacity",
	"fill",
	"fill-rule",
	"fill-opacity",
	"clip-rule",
	"stroke",
	"stroke-width",
	"stroke-linecap",
	"stroke-linejoin",
	"stroke-dasharray",
	"stroke-dashoffset",
	"stroke-miterlimit",
	"stroke-opacity",
	"stop-color",
	"stop-opacity",
	"vector-effect",
	"shape-rendering",
	"aria-hidden",
	"aria-expanded",
	"aria-selected",
	"aria-checked",
	"aria-disabled",
	"aria-pressed",
	"aria-current",
	"aria-orientation",
	"aria-haspopup",
	"aria-modal",
	"aria-busy",
	"aria-live",
	"aria-atomic",
	"aria-level",
	"aria-posinset",
	"aria-setsize",
	"aria-sort",
	"aria-readonly",
	"aria-required",
	"aria-invalid",
	"aria-multiline",
	"aria-multiselectable",
	"aria-autocomplete",
	"data-state",
	"data-side",
	"data-align",
	"data-orientation",
	"data-slot",
	"_cssText",
	"rr_width",
	"rr_height",
	"rr_left",
	"rr_top",
	"rr_position",
	"rr_scrollLeft",
	"rr_scrollTop",
	"rr_open",
	"rr_mediaState",
	"rr_mediaCurrentTime",
	"rr_mediaLoop",
	"rr_mediaMuted",
	"rr_mediaPlaybackRate",
	"rr_mediaVolume",
]);

const RRWEB_TEXT_NODE = 3;
const RRWEB_FULL_SNAPSHOT = 2;
const RRWEB_INCREMENTAL_SNAPSHOT = 3;
const RRWEB_PLUGIN = 6;
const RRWEB_MUTATION_SOURCE = 0;
const RRWEB_INPUT_SOURCE = 5;
const RRWEB_CONSOLE_PLUGIN = "rrweb/console@1";

function maskText(text: string): string {
	return text.replace(/\S/g, "*");
}

type Privacy = "masked" | "unmasked" | "unknown";

function privacyOf(
	hasAttribute: (name: string) => boolean,
	inherited: Privacy,
): Privacy {
	if (hasAttribute(RECORDING_MASK_ATTRIBUTE)) return "masked";
	if (hasAttribute(RECORDING_UNMASK_ATTRIBUTE)) return "unmasked";
	return inherited;
}

export function maskRecordedText(text: string, element?: HTMLElement): string {
	const marked = element?.closest(RECORDING_PRIVACY_SELECTOR);
	if (
		marked &&
		privacyOf((name) => marked.hasAttribute(name), "masked") === "unmasked"
	) {
		return text;
	}
	return maskText(text);
}

export function maskRecordedInput(): string {
	return MASKED_VALUE;
}

type Attributes = Record<string, unknown>;

interface SerializedNode {
	type?: number;
	tagName?: string;
	textContent?: unknown;
	isStyle?: boolean;
	attributes?: Attributes;
	childNodes?: SerializedNode[];
}

interface RecordingEvent {
	type?: number;
	data?: {
		source?: number;
		plugin?: string;
		text?: unknown;
		node?: SerializedNode;
		adds?: { node?: SerializedNode }[];
		attributes?: { attributes?: Attributes }[];
	};
}

function sanitizeStyleValue(value: string): string {
	return value.replace(/url\([^)]*\)/gi, "none");
}

function sanitizeStyle(style: unknown): unknown {
	if (typeof style === "string") {
		return sanitizeStyleValue(
			style.replace(/(^|;)\s*font-family\s*:[^;]*;?/gi, "$1"),
		);
	}
	if (!style || typeof style !== "object") return style;
	const diff = style as Record<string, unknown>;
	delete diff["font-family"];
	for (const [property, value] of Object.entries(diff)) {
		if (typeof value === "string") diff[property] = sanitizeStyleValue(value);
		if (Array.isArray(value) && typeof value[0] === "string") {
			diff[property] = [sanitizeStyleValue(value[0]), ...value.slice(1)];
		}
	}
	return diff;
}

function maskAttributes(
	attributes: Attributes | undefined,
	tagName: string | undefined,
): void {
	if (!attributes) return;
	for (const [name, value] of Object.entries(attributes)) {
		if (name === "style") {
			attributes[name] = sanitizeStyle(value);
			continue;
		}
		if (typeof value !== "string" || KEPT_VALUES.has(value)) continue;
		const isStylesheetHref =
			tagName === "link" && name === "href" && attributes.rel === "stylesheet";
		if (!KEPT_ATTRIBUTES.has(name) && !isStylesheetHref) {
			attributes[name] = MASKED_VALUE;
		}
	}
}

const STYLE_AND_SCRIPT_TAGS = new Set(["script", "style"]);

function maskTextNode(node: SerializedNode, parentTag: string | undefined) {
	if (typeof node.textContent !== "string" || node.isStyle) return;
	if (parentTag && STYLE_AND_SCRIPT_TAGS.has(parentTag)) return;
	node.textContent = maskText(node.textContent);
}

function maskNodeTree(root: SerializedNode | undefined, rootPrivacy: Privacy) {
	type Entry = { node: SerializedNode; privacy: Privacy; parentTag?: string };
	const stack: Entry[] = root ? [{ node: root, privacy: rootPrivacy }] : [];
	for (let entry = stack.pop(); entry; entry = stack.pop()) {
		const { node, parentTag } = entry;
		if (node.type === RRWEB_TEXT_NODE) {
			if (entry.privacy === "masked") maskTextNode(node, parentTag);
			continue;
		}
		const attributes = node.attributes;
		const privacy = privacyOf(
			(name) => attributes !== undefined && name in attributes,
			entry.privacy,
		);
		maskAttributes(attributes, node.tagName);
		for (const child of node.childNodes ?? []) {
			stack.push({ node: child, privacy, parentTag: node.tagName });
		}
	}
}

function isConsoleEvent(event: RecordingEvent): boolean {
	return (
		event.type === RRWEB_PLUGIN && event.data?.plugin === RRWEB_CONSOLE_PLUGIN
	);
}

function maskEvent(event: RecordingEvent): void {
	if (event.type === RRWEB_FULL_SNAPSHOT) {
		maskNodeTree(event.data?.node, "masked");
		return;
	}
	if (event.type !== RRWEB_INCREMENTAL_SNAPSHOT || !event.data) return;
	if (event.data.source === RRWEB_INPUT_SOURCE) {
		if (typeof event.data.text === "string") event.data.text = MASKED_VALUE;
		return;
	}
	if (event.data.source !== RRWEB_MUTATION_SOURCE) return;
	for (const add of event.data.adds ?? []) maskNodeTree(add.node, "unknown");
	for (const change of event.data.attributes ?? []) {
		maskAttributes(change.attributes, undefined);
	}
}

export function maskRecordingEvents<
	T extends { event: string; properties: Record<string, unknown> } | null,
>(capture: T): T {
	if (capture?.event !== "$snapshot") return capture;
	const events = capture.properties.$snapshot_data;
	if (!Array.isArray(events)) return capture;
	const kept = (events as RecordingEvent[]).filter(
		(event) => !isConsoleEvent(event),
	);
	for (const event of kept) maskEvent(event);
	capture.properties.$snapshot_data = kept;
	return capture;
}

export function stripLinkTargets<
	T extends { event: string; properties: Record<string, unknown> } | null,
>(capture: T): T {
	if (!capture || capture.event === "$snapshot") return capture;
	delete capture.properties.$external_click_url;
	const chain = capture.properties.$elements_chain;
	if (typeof chain === "string") {
		capture.properties.$elements_chain = chain.replace(
			/(?<=^|[:"])(?:attr__)?href="(?:[^"\\]|\\.)*"/g,
			"",
		);
	}
	return capture;
}

const HOME_DIRECTORY =
	/(?:[A-Za-z]:[\\/]+Users|\/Users|\/home)[\\/]+[^\\/\s"'`?#:]+/g;

function scrubHomeDirectory(value: unknown): unknown {
	return typeof value === "string" ? value.replace(HOME_DIRECTORY, "~") : value;
}

interface ExceptionEntry {
	value?: unknown;
	stacktrace?: { frames?: { filename?: unknown; abs_path?: unknown }[] };
}

export function scrubExceptionPaths<
	T extends { event: string; properties: Record<string, unknown> } | null,
>(capture: T): T {
	if (capture?.event !== "$exception") return capture;
	const exceptions = capture.properties.$exception_list;
	if (!Array.isArray(exceptions)) return capture;
	for (const exception of exceptions as ExceptionEntry[]) {
		exception.value = scrubHomeDirectory(exception.value);
		for (const frame of exception.stacktrace?.frames ?? []) {
			frame.filename = scrubHomeDirectory(frame.filename);
			if ("abs_path" in frame)
				frame.abs_path = scrubHomeDirectory(frame.abs_path);
		}
	}
	return capture;
}

export const POSTHOG_PRIVACY_CONFIG = {
	mask_all_text: true,
	mask_all_element_attributes: true,
	enable_recording_console_log: false,
	session_recording: {
		maskAllInputs: true,
		maskInputFn: maskRecordedInput,
		maskTextSelector: "*",
		maskTextFn: maskRecordedText,
		blockSelector: "img",
		compress_events: false,
	},
};
