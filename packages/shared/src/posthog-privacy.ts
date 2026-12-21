const MASK_TEXT_CLASS = "ph-mask";
const BLOCK_CLASS = "ph-no-capture";
const EDITABLE_SELECTOR = '[contenteditable]:not([contenteditable="false"])';
const BLOCKED_ROOT_CLASSES = ["xterm", "cm-editor"];
const BLOCKED_ROOT_TAGS = ["diffs-container"];
const BLOCK_SELECTOR = [
	"img",
	...BLOCKED_ROOT_CLASSES.map((name) => `.${name}`),
	...BLOCKED_ROOT_TAGS,
].join(", ");
const ZONE_CLASSES = new Set([
	MASK_TEXT_CLASS,
	BLOCK_CLASS,
	...BLOCKED_ROOT_CLASSES,
]);
const ZONE_SELECTOR = [
	...[...ZONE_CLASSES].map((name) => `.${name}`),
	EDITABLE_SELECTOR,
	...BLOCKED_ROOT_TAGS,
].join(", ");

const MASKED_VALUE = "***";

const KEPT_VALUES = new Set(["", "true", "false"]);

const READABLE_OUTSIDE_ZONES = new Set(["aria-label", "placeholder", "alt"]);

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

const DOM_ELEMENT_NODE = 1;
const DOM_DOCUMENT_NODE = 9;
const RRWEB_FULL_SNAPSHOT = 2;
const RRWEB_INCREMENTAL_SNAPSHOT = 3;
const RRWEB_PLUGIN = 6;
const RRWEB_MUTATION_SOURCE = 0;
const RRWEB_INPUT_SOURCE = 5;
const RRWEB_CONSOLE_PLUGIN = "rrweb/console@1";

type NodeRoot = { host?: Element; defaultView?: Window | null };

function hostOf(node: Node): Element | null | undefined {
	const root = node.getRootNode() as NodeRoot;
	return root.host ?? root.defaultView?.frameElement;
}

function isInZone(element: Element): boolean {
	for (let current: Element | null | undefined = element; current; ) {
		if (current.closest(ZONE_SELECTOR)) return true;
		current = hostOf(current);
	}
	return false;
}

export function maskRecordedInput(): string {
	return MASKED_VALUE;
}

type Attributes = Record<string, unknown>;

interface SerializedNode {
	id?: number;
	type?: number;
	tagName?: string;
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
		adds?: { parentId?: number; node?: SerializedNode }[];
		removes?: { id?: number }[];
		attributes?: { id?: number; attributes?: Attributes }[];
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
	inZone: boolean,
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
		const isReadable =
			KEPT_ATTRIBUTES.has(name) ||
			isStylesheetHref ||
			(!inZone && READABLE_OUTSIDE_ZONES.has(name));
		if (!isReadable) {
			attributes[name] = MASKED_VALUE;
		}
	}
}

function isZone(node: SerializedNode): boolean {
	const attributes = node.attributes ?? {};
	const { contenteditable: editable, class: className } = attributes;
	return (
		(node.tagName !== undefined && BLOCKED_ROOT_TAGS.includes(node.tagName)) ||
		(editable !== undefined && editable !== "false") ||
		(typeof className === "string" &&
			className.split(/\s+/).some((name) => ZONE_CLASSES.has(name)))
	);
}

const zoneOfRecordedNode = new Map<number, boolean>();

function maskNodeTree(root: SerializedNode | undefined, rootInZone: boolean) {
	const stack = root ? [{ node: root, parentInZone: rootInZone }] : [];
	for (let entry = stack.pop(); entry; entry = stack.pop()) {
		const { node, parentInZone } = entry;
		const inZone = parentInZone || isZone(node);
		if (node.id !== undefined) zoneOfRecordedNode.set(node.id, inZone);
		maskAttributes(node.attributes, node.tagName, inZone);
		for (const child of node.childNodes ?? []) {
			stack.push({ node: child, parentInZone: inZone });
		}
	}
}

interface RecorderMirror {
	getNode(id: number): Node | null;
}

function recorderMirror(): RecorderMirror | undefined {
	const extensions = (
		globalThis as {
			__PosthogExtensions__?: {
				rrweb?: { record?: { mirror?: RecorderMirror } };
			};
		}
	).__PosthogExtensions__;
	return extensions?.rrweb?.record?.mirror;
}

function isLiveNodeInZone(id: number): boolean | undefined {
	const node = recorderMirror()?.getNode(id);
	if (node?.nodeType === DOM_DOCUMENT_NODE) {
		const frame = (node as Document).defaultView?.frameElement;
		return frame ? isInZone(frame) : false;
	}
	const element =
		node?.nodeType === DOM_ELEMENT_NODE
			? (node as Element)
			: node?.parentElement;
	return element ? isInZone(element) : undefined;
}

function isRecordedNodeInZone(id: number | undefined): boolean {
	if (id === undefined) return true;
	const recorded = zoneOfRecordedNode.get(id);
	const live = isLiveNodeInZone(id);
	if (recorded === undefined && live === undefined) return true;
	return recorded === true || live === true;
}

function isConsoleEvent(event: RecordingEvent): boolean {
	return (
		event.type === RRWEB_PLUGIN && event.data?.plugin === RRWEB_CONSOLE_PLUGIN
	);
}

function maskEvent(event: RecordingEvent): void {
	if (event.type === RRWEB_FULL_SNAPSHOT) {
		zoneOfRecordedNode.clear();
		maskNodeTree(event.data?.node, false);
		return;
	}
	if (event.type !== RRWEB_INCREMENTAL_SNAPSHOT || !event.data) return;
	if (event.data.source === RRWEB_INPUT_SOURCE) {
		if (typeof event.data.text === "string") event.data.text = MASKED_VALUE;
		return;
	}
	if (event.data.source !== RRWEB_MUTATION_SOURCE) return;
	for (const { id } of event.data.removes ?? []) {
		if (id !== undefined) zoneOfRecordedNode.delete(id);
	}
	for (const add of event.data.adds ?? []) {
		maskNodeTree(add.node, isRecordedNodeInZone(add.parentId));
	}
	for (const change of event.data.attributes ?? []) {
		maskAttributes(
			change.attributes,
			undefined,
			isRecordedNodeInZone(change.id),
		);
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
		maskTextSelector: EDITABLE_SELECTOR,
		blockSelector: BLOCK_SELECTOR,
		compress_events: false,
	},
};
