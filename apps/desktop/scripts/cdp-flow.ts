/**
 * Runs a flow of UI steps against a running dev build, in one process.
 *
 *   RENDERER_REMOTE_DEBUG_PORT=9333 bun run dev      # then, from the repo root:
 *   RENDERER_REMOTE_DEBUG_PORT=9333 bun run apps/desktop/scripts/cdp-flow.ts flow.json
 *   RENDERER_REMOTE_DEBUG_PORT=9333 bun run apps/desktop/scripts/cdp-flow.ts - <<'EOF'
 *   [{ "click": "button=Add account" }, { "waitFor": "dialog=" }, { "screenshot": "sheet" }]
 *   EOF
 *
 * DESKTOP_VITE_PORT comes from the root .env when the working directory is the repo root.
 * Steps and targets: .agents/skills/cdp-verification/SKILL.md.
 * Exits 0 on PASS. Exits 1 on a failed step, a flow that is not valid, or a lost connection.
 * Dependency-free (Bun WebSocket + fetch).
 */

import { mkdir, readdir, rm } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const PORT = process.env.RENDERER_REMOTE_DEBUG_PORT;
const VITE_PORT = process.env.DESKTOP_VITE_PORT;
const DEFAULT_TIMEOUT_MS = 10_000;
const SEND_TIMEOUT_MS = 15_000;
const POLL_MS = 60;
const MIN_LOOKUP_MS = 250;

const TARGET_ACTIONS = [
	"click",
	"hover",
	"drag",
	"waitFor",
	"waitGone",
	"read",
];
const TEXT_ACTIONS = [
	...TARGET_ACTIONS,
	"type",
	"press",
	"eval",
	"expect",
	"screenshot",
];
const ACTIONS = [...TEXT_ACTIONS, "wait", "list"];
const TIMED_ACTIONS = [...TARGET_ACTIONS, "eval", "expect"];
const OPTIONS = [
	"to",
	"toNth",
	"within",
	"nth",
	"count",
	"timeout",
	"optional",
];

interface Step {
	click?: string;
	hover?: string;
	drag?: string;
	to?: string;
	toNth?: number;
	type?: string;
	press?: string;
	waitFor?: string;
	waitGone?: string;
	wait?: number;
	eval?: string;
	expect?: string;
	read?: string;
	list?: boolean;
	screenshot?: string;
	within?: string;
	nth?: number;
	count?: number;
	timeout?: number;
	optional?: boolean;
}

interface FindSpec {
	target: string;
	within?: string;
	nth?: number;
	scroll?: boolean;
	hit?: boolean;
	enabled?: boolean;
	list?: boolean;
}

type Found =
	| { ok: true; x: number; y: number; text: string; count: number }
	| {
			ok: false;
			gone: boolean;
			outside?: boolean;
			containerGone?: boolean;
			why: string;
			count: number;
	  };

interface CdpTarget {
	type: string;
	url: string;
	webSocketDebuggerUrl?: string;
}

interface EvalResult {
	result?: { value?: unknown };
	exceptionDetails?: { text?: string; exception?: { description?: string } };
}

interface Chord {
	key: string;
	code: string;
	vk: number;
	text?: string;
	modifiers: number;
}

// Runs in the renderer, so it cannot use anything outside its own body.
function findInPage(spec: FindSpec): Found {
	const ROLES = new Map(
		Object.entries({
			button:
				"button,[role=button],input[type=button],input[type=submit],input[type=reset]",
			link: "a[href],[role=link]",
			menuitem: "[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox]",
			tab: "[role=tab]",
			option: "option,[role=option]",
			checkbox: "input[type=checkbox],[role=checkbox]",
			switch: "[role=switch]",
			radio: "input[type=radio],[role=radio]",
			dialog: "dialog,[role=dialog],[role=alertdialog]",
			textbox:
				"input:not([type]),input[type=text],input[type=email],input[type=password],input[type=search],textarea,[role=textbox],[contenteditable=true]",
			heading: "h1,h2,h3,h4,h5,h6,[role=heading]",
			row: "tr,[role=row]",
			combobox: "select,[role=combobox]",
			treeitem: "[role=treeitem]",
		}),
	);
	const FIELDS =
		"input,select,textarea,[role=textbox],[role=combobox],[contenteditable=true]";
	const norm = (s: string | null | undefined) =>
		(s ?? "").replace(/\s+/g, " ").trim();
	const squash = (s: string | null | undefined) =>
		(s ?? "").replace(/\s+/g, "").toLowerCase();
	const textOf = (el: Element) =>
		norm((el as HTMLElement).innerText ?? el.textContent);
	const labelOf = (el: Element) => {
		const label = (el as HTMLInputElement).labels?.[0];
		if (!label) return "";
		const own = label.contains(el) ? textOf(el) : "";
		return norm(own ? textOf(label).replace(own, "") : textOf(label));
	};
	const nameOf = (el: Element) => {
		const ids = el.getAttribute("aria-labelledby");
		const labelled = ids
			? ids
					.split(/\s+/)
					.map((id) => document.getElementById(id)?.textContent)
					.join(" ")
			: "";
		const buttonValue = el.matches(
			"input[type=button],input[type=submit],input[type=reset]",
		)
			? (el as HTMLInputElement).value
			: "";
		const own = el.matches(FIELDS)
			? labelOf(el) ||
				norm(el.getAttribute("placeholder")) ||
				norm(el.getAttribute("aria-placeholder")) ||
				norm(buttonValue)
			: textOf(el) || labelOf(el);
		return (
			norm(el.getAttribute("aria-label")) ||
			norm(labelled) ||
			own ||
			norm(el.getAttribute("title"))
		);
	};
	const ownText = (el: Element) =>
		norm(
			[...el.childNodes]
				.filter((node) => node.nodeType === Node.TEXT_NODE)
				.map((node) => node.textContent)
				.join(" "),
		);
	const visible = (el: Element) => {
		const r = el.getBoundingClientRect();
		const s = getComputedStyle(el);
		return (
			r.width > 0 &&
			r.height > 0 &&
			s.visibility !== "hidden" &&
			s.display !== "none"
		);
	};
	const resolveTarget = (root: ParentNode, target: string): Element[] => {
		const m = /^([a-z]+)(~?=)([\s\S]*)$/.exec(target);
		if (!m) {
			let all: NodeListOf<Element>;
			try {
				all = root.querySelectorAll(target);
			} catch {
				throw new Error(`"${target}" is not a valid CSS selector`);
			}
			return [...all].filter(visible);
		}
		const kind = m[1] ?? "";
		const want = m[3] ?? "";
		const exact = m[2] === "=";
		const matches = (value: string) =>
			want === "" || (exact ? value === want : value.includes(want));
		if (kind !== "text") {
			const selector = ROLES.get(kind) ?? `[role=${kind}]`;
			return [...root.querySelectorAll(selector)].filter(
				(el) => visible(el) && matches(nameOf(el)),
			);
		}
		const all = [...root.querySelectorAll("*")].filter(
			(el) =>
				squash(el.textContent).includes(squash(want)) &&
				visible(el) &&
				(matches(textOf(el)) || matches(ownText(el))),
		);
		return all.filter((el) => !all.some((o) => o !== el && el.contains(o)));
	};

	let root: ParentNode = document;
	if (spec.within) {
		const container = resolveTarget(document, spec.within)[0];
		if (!container) {
			return {
				ok: false,
				gone: false,
				containerGone: true,
				why: `nothing matches within ${spec.within}`,
				count: 0,
			};
		}
		root = container;
	}

	if (spec.list) {
		const counts = new Map<string, number>();
		for (const [role, selector] of ROLES) {
			for (const el of root.querySelectorAll(selector)) {
				if (!visible(el)) continue;
				const name = nameOf(el);
				const entry =
					name.length > 60
						? `${role}~=${name.slice(0, 60)}`
						: `${role}=${name}`;
				counts.set(entry, (counts.get(entry) ?? 0) + 1);
			}
		}
		const lines = [...counts].map(([entry, n]) =>
			n > 1 ? `${entry}  (x${n})` : entry,
		);
		const shown = lines.slice(0, 120);
		if (lines.length > shown.length) {
			shown.push(
				`(${lines.length - shown.length} more. Use "within" to list a part of the page.)`,
			);
		}
		return {
			ok: true,
			x: 0,
			y: 0,
			text: shown.join("\n"),
			count: lines.length,
		};
	}

	const found = resolveTarget(root, spec.target);
	const count = found.length;
	const el = found[(spec.nth ?? 1) - 1];
	if (!el) {
		const why = spec.nth ? `no match number ${spec.nth}` : "missing";
		return { ok: false, gone: true, why, count };
	}
	const centre = () => {
		const r = el.getBoundingClientRect();
		return {
			x: r.left + r.width / 2,
			y: r.top + r.height / 2,
			inside:
				r.top >= 0 &&
				r.left >= 0 &&
				r.bottom <= innerHeight &&
				r.right <= innerWidth,
		};
	};
	const topAt = (at: { x: number; y: number }) =>
		document.elementFromPoint(at.x, at.y);
	const blocker = (top: Element | null) => {
		if (!top) return "outside the window";
		const passesThrough =
			top.contains(el) && getComputedStyle(el).pointerEvents === "none";
		const label = (el as HTMLInputElement).labels?.[0];
		if (el.contains(top) || passesThrough || label?.contains(top)) return "";
		return `covered by ${top.tagName.toLowerCase()} "${textOf(top).slice(0, 40)}"`;
	};
	let at = centre();
	if (spec.scroll && (!at.inside || (spec.hit && blocker(topAt(at))))) {
		el.scrollIntoView({
			block: "center",
			inline: "center",
			behavior: "instant",
		});
		at = centre();
	}
	if (spec.hit) {
		const disabled =
			(el as HTMLButtonElement).disabled ||
			el.getAttribute("aria-disabled") === "true";
		if (spec.enabled && disabled) {
			return { ok: false, gone: false, why: "disabled", count };
		}
		const top = topAt(at);
		const why = blocker(top);
		if (why) return { ok: false, gone: false, outside: !top, why, count };
	}
	const value = (el as HTMLInputElement).value;
	const text = el.matches("input[type=password]")
		? value && "(password, not shown)"
		: el.matches("input:not([type=checkbox],[type=radio]),textarea,select")
			? norm(value)
			: textOf(el);
	return { ok: true, x: at.x, y: at.y, text: text.slice(0, 2000), count };
}

const MODIFIERS = new Map([
	["Alt", 1],
	["Option", 1],
	["Control", 2],
	["Ctrl", 2],
	["Meta", 4],
	["Cmd", 4],
	["Command", 4],
	["Shift", 8],
]);
const NAMED_KEYS = new Map<string, { vk: number; text?: string }>([
	["Enter", { vk: 13, text: "\r" }],
	["Escape", { vk: 27 }],
	["Tab", { vk: 9 }],
	["Backspace", { vk: 8 }],
	["Delete", { vk: 46 }],
	["Space", { vk: 32, text: " " }],
	["ArrowLeft", { vk: 37 }],
	["ArrowUp", { vk: 38 }],
	["ArrowRight", { vk: 39 }],
	["ArrowDown", { vk: 40 }],
	["Home", { vk: 36 }],
	["End", { vk: 35 }],
	["PageUp", { vk: 33 }],
	["PageDown", { vk: 34 }],
	...Array.from(
		{ length: 12 },
		(_, i) => [`F${i + 1}`, { vk: 112 + i }] as [string, { vk: number }],
	),
]);
const SHIFTED_DIGITS = ")!@#$%^&*(";
const PUNCTUATION = new Map([
	["-", { code: "Minus", vk: 189, shifted: "_" }],
	["=", { code: "Equal", vk: 187, shifted: "+" }],
	["[", { code: "BracketLeft", vk: 219, shifted: "{" }],
	["]", { code: "BracketRight", vk: 221, shifted: "}" }],
	["\\", { code: "Backslash", vk: 220, shifted: "|" }],
	[";", { code: "Semicolon", vk: 186, shifted: ":" }],
	["'", { code: "Quote", vk: 222, shifted: '"' }],
	[",", { code: "Comma", vk: 188, shifted: "<" }],
	[".", { code: "Period", vk: 190, shifted: ">" }],
	["/", { code: "Slash", vk: 191, shifted: "?" }],
	["`", { code: "Backquote", vk: 192, shifted: "~" }],
]);

export function parseChord(chord: string): Chord {
	const parts = chord.split("+");
	const last = parts.pop() ?? "";
	const name = last === "Esc" ? "Escape" : last;
	let modifiers = 0;
	for (const part of parts) {
		const bit = MODIFIERS.get(part);
		if (!bit) {
			throw new Error(
				`press ${chord}: unknown modifier "${part}". Use Control, Meta, Alt or Shift.`,
			);
		}
		modifiers |= bit;
	}
	const typed = (modifiers & ~8) === 0;
	const named = NAMED_KEYS.get(name);
	if (named) {
		return {
			key: name === "Space" ? " " : name,
			code: name,
			vk: named.vk,
			text: typed ? named.text : undefined,
			modifiers,
		};
	}
	if (/^[a-z]$/i.test(name)) {
		const lower = typed ? name : name.toLowerCase();
		const key = modifiers & 8 ? name.toUpperCase() : lower;
		return {
			key,
			code: `Key${name.toUpperCase()}`,
			vk: name.toUpperCase().charCodeAt(0),
			text: typed ? key : undefined,
			modifiers,
		};
	}
	const punctuation = PUNCTUATION.get(name);
	if (/^\d$/.test(name) || punctuation) {
		const shifted = punctuation?.shifted ?? SHIFTED_DIGITS[Number(name)];
		const key = modifiers & 8 && shifted ? shifted : name;
		return {
			key,
			code: punctuation?.code ?? `Digit${name}`,
			vk: punctuation?.vk ?? name.charCodeAt(0),
			text: typed ? key : undefined,
			modifiers,
		};
	}
	throw new Error(
		`press ${chord}: unknown key "${last}". Use a letter, a digit, one of ${[...PUNCTUATION.keys()].join(" ")} or ${[...NAMED_KEYS.keys()].join(", ")}.`,
	);
}

function checkStep(step: unknown): string[] {
	if (typeof step !== "object" || step === null || Array.isArray(step)) {
		return ["is not an object"];
	}
	const record = step as Record<string, unknown>;
	const keys = Object.keys(record);
	const problems: string[] = [];
	const unknown = keys.filter(
		(key) => !ACTIONS.includes(key) && !OPTIONS.includes(key),
	);
	if (unknown.length) problems.push(`unknown key ${unknown.join(", ")}`);
	const actions = keys.filter((key) => ACTIONS.includes(key));
	const action = actions[0];
	if (!action || actions.length > 1) {
		problems.push(
			action
				? `has ${actions.length} actions (${actions.join(", ")}). Use one step for each.`
				: `has no action. Actions: ${ACTIONS.join(", ")}.`,
		);
		return problems;
	}
	const has = (key: string) => record[key] !== undefined;
	const isText = (key: string) =>
		typeof record[key] === "string" && record[key] !== "";
	const isWhole = (key: string, min: number) =>
		Number.isInteger(record[key]) && (record[key] as number) >= min;
	const hasTarget = TARGET_ACTIONS.includes(action);

	if (TEXT_ACTIONS.includes(action) && !isText(action)) {
		problems.push(`${action} must be a string that is not empty`);
	}
	if (action === "wait" && !isWhole("wait", 0)) {
		problems.push("wait must be a number of milliseconds");
	}
	if (action === "list" && record.list !== true) {
		problems.push("list must be true");
	}
	if (
		action === "screenshot" &&
		typeof record.screenshot === "string" &&
		!/^[\w.-]+$/.test(record.screenshot)
	) {
		problems.push("screenshot must be a file name without a directory");
	}
	if (action === "press" && isText("press")) {
		try {
			parseChord(record.press as string);
		} catch (error) {
			problems.push((error as Error).message);
		}
	}
	if (action === "drag" ? !isText("to") : has("to") || has("toNth")) {
		problems.push(
			action === "drag"
				? "drag needs `to`"
				: "`to` and `toNth` are for drag only",
		);
	}
	if (
		has("within") &&
		!(isText("within") && (hasTarget || action === "list"))
	) {
		problems.push(`within must be a target, and ${action} must use a target`);
	}
	for (const key of ["nth", "toNth"]) {
		if (has(key) && !(isWhole(key, 1) && hasTarget)) {
			problems.push(
				`${key} must be 1 or more, and ${action} must use a target`,
			);
		}
	}
	if (has("count") && !(isWhole("count", 0) && action === "waitFor")) {
		problems.push("count must be 0 or more, and it is for waitFor only");
	}
	if (has("count") && has("nth")) {
		problems.push("count and nth cannot be in the same step");
	}
	if (
		has("timeout") &&
		!(
			typeof record.timeout === "number" &&
			Number.isFinite(record.timeout) &&
			record.timeout > 0
		)
	) {
		problems.push("timeout must be a number of milliseconds");
	}
	if (has("timeout") && !TIMED_ACTIONS.includes(action)) {
		problems.push(`${action} does not wait, so it does not use timeout`);
	}
	if (has("optional") && typeof record.optional !== "boolean") {
		problems.push("optional must be true or false");
	}
	return problems;
}

export function checkFlow(flow: unknown): string[] {
	if (!Array.isArray(flow)) return ["The flow must be a JSON array of steps."];
	return flow.flatMap((step, index) =>
		checkStep(step).map((problem) => `step ${index + 1}: ${problem}`),
	);
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const asExpression = (source: string) => `(async () => (${source}))()`;

class ConnectionLost extends Error {}

class Cdp {
	private nextId = 0;
	private lost: ConnectionLost | undefined;
	private pending = new Map<
		number,
		{
			resolve: (value: unknown) => void;
			reject: (error: Error) => void;
			timer: ReturnType<typeof setTimeout>;
		}
	>();
	readonly consoleErrors: string[] = [];

	get connectionLost() {
		return this.lost;
	}

	constructor(
		private ws: WebSocket,
		readonly url: string,
		private since: number,
	) {
		ws.addEventListener("message", (event) => {
			const msg = JSON.parse(event.data as string);
			if (msg.id !== undefined) {
				const waiter = this.pending.get(msg.id);
				if (!waiter) return;
				this.pending.delete(msg.id);
				clearTimeout(waiter.timer);
				if (msg.error) waiter.reject(new Error(msg.error.message));
				else waiter.resolve(msg.result);
				return;
			}
			if (!(msg.params?.timestamp >= this.since)) return;
			if (
				msg.method === "Runtime.consoleAPICalled" &&
				msg.params.type === "error"
			) {
				const first = msg.params.args?.[0];
				this.consoleErrors.push(String(first?.value ?? first?.description));
			}
			if (msg.method === "Runtime.exceptionThrown") {
				const details = msg.params.exceptionDetails;
				this.consoleErrors.push(
					String(details?.exception?.description ?? details?.text),
				);
			}
		});
		ws.addEventListener("close", () => {
			this.lost = new ConnectionLost("the connection to the app closed");
			for (const waiter of this.pending.values()) {
				clearTimeout(waiter.timer);
				waiter.reject(this.lost);
			}
			this.pending.clear();
		});
	}

	static async connect(port: string, vitePort: string): Promise<Cdp> {
		const since = Date.now();
		const targets = (await fetch(`http://127.0.0.1:${port}/json/list`, {
			signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
		})
			.then((res) => res.json())
			.catch(() => {
				throw new Error(
					`No debug port on :${port}. Start the app with RENDERER_REMOTE_DEBUG_PORT=${port}.`,
				);
			})) as CdpTarget[];
		const pages = targets.filter(
			(t) =>
				t.type === "page" &&
				t.webSocketDebuggerUrl &&
				URL.parse(t.url)?.host === `localhost:${vitePort}`,
		);
		const page = pages.find((t) => t.url.includes("#/")) ?? pages[0];
		if (!page?.webSocketDebuggerUrl) {
			throw new Error(
				`No renderer of localhost:${vitePort} on debug port :${port}.`,
			);
		}
		const ws = new WebSocket(page.webSocketDebuggerUrl);
		await new Promise((done, fail) => {
			const timer = setTimeout(() => {
				ws.close();
				fail(
					new Error(`The renderer did not answer in ${SEND_TIMEOUT_MS} ms.`),
				);
			}, SEND_TIMEOUT_MS);
			ws.addEventListener("open", () => {
				clearTimeout(timer);
				done(undefined);
			});
			ws.addEventListener("error", () => {
				clearTimeout(timer);
				fail(new Error("websocket error"));
			});
		});
		const cdp = new Cdp(ws, page.url, since);
		await cdp.send("Runtime.enable");
		return cdp;
	}

	send(
		method: string,
		params: object = {},
		timeoutMs = SEND_TIMEOUT_MS,
	): Promise<unknown> {
		if (this.lost) return Promise.reject(this.lost);
		const id = ++this.nextId;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`${method}: no answer in ${timeoutMs} ms`));
			}, timeoutMs);
			this.pending.set(id, { resolve, reject, timer });
			this.ws.send(JSON.stringify({ id, method, params }));
		});
	}

	async evaluate(expression: string, timeoutMs?: number): Promise<unknown> {
		const out = (await this.send(
			"Runtime.evaluate",
			{ expression, awaitPromise: true, returnByValue: true },
			timeoutMs,
		)) as EvalResult;
		if (out.exceptionDetails) {
			const description =
				out.exceptionDetails.exception?.description ??
				out.exceptionDetails.text ??
				"page threw";
			throw new Error(description.split("\n")[0]);
		}
		return out.result?.value;
	}

	find(spec: FindSpec, timeoutMs?: number): Promise<Found> {
		return this.evaluate(
			`(${findInPage.toString()})(${JSON.stringify(spec)})`,
			timeoutMs,
		) as Promise<Found>;
	}

	close() {
		this.ws.close();
	}
}

async function locate(
	cdp: Cdp,
	step: Step,
	target: string,
	how: { nth?: number; scroll?: boolean; hit?: boolean; enabled?: boolean },
) {
	const deadline = Date.now() + (step.timeout ?? DEFAULT_TIMEOUT_MS);
	let last: { x: number; y: number } | undefined;
	for (;;) {
		const found = await cdp.find(
			{ target, within: step.within, ...how },
			Math.max(deadline - Date.now(), MIN_LOOKUP_MS),
		);
		if (found.ok) {
			const still =
				last &&
				Math.abs(last.x - found.x) < 1 &&
				Math.abs(last.y - found.y) < 1;
			if (still || !(how.hit || how.scroll)) return found;
		}
		last = found.ok ? found : undefined;
		if (Date.now() > deadline) {
			const why = found.ok ? "it does not stop moving" : found.why;
			throw new Error(`${target}: ${why}, ${found.count} match(es)`);
		}
		await sleep(POLL_MS);
	}
}

async function poll(
	step: Step,
	failure: () => string,
	check: (leftMs: number) => Promise<boolean>,
) {
	const deadline = Date.now() + (step.timeout ?? DEFAULT_TIMEOUT_MS);
	for (;;) {
		if (await check(Math.max(deadline - Date.now(), MIN_LOOKUP_MS))) return;
		if (Date.now() > deadline) throw new Error(failure());
		await sleep(POLL_MS);
	}
}

function mouse(
	cdp: Cdp,
	type: "mouseMoved" | "mousePressed" | "mouseReleased",
	at: { x: number; y: number },
	held: boolean,
) {
	return cdp.send("Input.dispatchMouseEvent", {
		type,
		x: at.x,
		y: at.y,
		button: type === "mouseMoved" && !held ? "none" : "left",
		buttons: held ? 1 : 0,
		clickCount: type === "mouseMoved" ? 0 : 1,
	});
}

async function press(cdp: Cdp, chord: Chord) {
	const base = {
		key: chord.key,
		code: chord.code,
		windowsVirtualKeyCode: chord.vk,
		modifiers: chord.modifiers,
	};
	await cdp.send("Input.dispatchKeyEvent", {
		...base,
		type: chord.text ? "keyDown" : "rawKeyDown",
		text: chord.text,
	});
	await cdp.send("Input.dispatchKeyEvent", { ...base, type: "keyUp" });
}

const FOCUSED_FIELD = `(() => {
	let el = document.activeElement;
	while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
	if (!el) return "";
	if (el.matches("input[type=password]:not([readonly])")) return "password";
	return el.isContentEditable || el.matches(
		"textarea:not([readonly]),input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=file],[readonly])",
	) ? "text" : "";
})()`;

async function screenshot(cdp: Cdp, path: string) {
	const shot = (await cdp.send("Page.captureScreenshot", {
		format: "png",
	})) as { data: string };
	await Bun.write(path, Buffer.from(shot.data, "base64"));
}

async function runStep(
	cdp: Cdp,
	step: Step,
	outDir: string,
	index: number,
): Promise<string> {
	const timeoutMs = step.timeout ?? DEFAULT_TIMEOUT_MS;
	if (step.click !== undefined) {
		const at = await locate(cdp, step, step.click, {
			nth: step.nth,
			scroll: true,
			hit: true,
			enabled: true,
		});
		await mouse(cdp, "mouseMoved", at, false);
		await mouse(cdp, "mousePressed", at, true);
		await mouse(cdp, "mouseReleased", at, false);
		return `click ${step.click}`;
	}
	if (step.hover !== undefined) {
		const at = await locate(cdp, step, step.hover, {
			nth: step.nth,
			scroll: true,
			hit: true,
		});
		await mouse(cdp, "mouseMoved", at, false);
		return `hover ${step.hover}`;
	}
	if (step.drag !== undefined && step.to !== undefined) {
		const to = await locate(cdp, step, step.to, {
			nth: step.toNth,
			scroll: true,
		});
		const start = { target: step.drag, within: step.within, nth: step.nth };
		const first = await cdp.find({ ...start, hit: true });
		if (!first.ok && first.outside) {
			throw new Error(
				`${step.drag}: ${first.why} when ${step.to} is in view. A drag needs the two targets in view at the same time.`,
			);
		}
		const from = await locate(cdp, step, step.drag, {
			nth: step.nth,
			hit: true,
		});
		await mouse(cdp, "mouseMoved", from, false);
		await mouse(cdp, "mousePressed", from, true);
		let moved: boolean;
		try {
			for (let i = 1; i <= 12; i++) {
				const at = {
					x: from.x + ((to.x - from.x) * i) / 12,
					y: from.y + ((to.y - from.y) * i) / 12,
				};
				await mouse(cdp, "mouseMoved", at, true);
				await sleep(16);
			}
			await sleep(120);
			const now = await cdp.find({
				target: step.to,
				within: step.within,
				nth: step.toNth,
			});
			moved =
				!now.ok || Math.abs(now.x - to.x) >= 1 || Math.abs(now.y - to.y) >= 1;
		} catch (error) {
			await mouse(cdp, "mouseReleased", to, false).catch(() => undefined);
			throw error;
		}
		await mouse(cdp, "mouseReleased", to, false);
		return moved
			? `drag ${step.drag} to ${step.to}. ${step.to} moved during the drag, so the release was at its first position: check the result`
			: `drag ${step.drag} to ${step.to}`;
	}
	if (step.type !== undefined) {
		const field = await cdp.evaluate(FOCUSED_FIELD);
		if (!field) {
			throw new Error(
				"type: no editable text field has the focus. Click one first.",
			);
		}
		await cdp.send("Input.insertText", { text: step.type });
		return field === "password"
			? `type ${step.type.length} characters into a password field`
			: `type ${JSON.stringify(step.type)}`;
	}
	if (step.press !== undefined) {
		await press(cdp, parseChord(step.press));
		return `press ${step.press}`;
	}
	if (step.waitFor !== undefined) {
		const target = step.waitFor;
		if (step.count === undefined) {
			const found = await locate(cdp, step, target, { nth: step.nth });
			return `waitFor ${target} (${found.count})`;
		}
		let seen = "";
		await poll(
			step,
			() => `${target}: want ${step.count}, found ${seen}`,
			async (leftMs) => {
				const found = await cdp.find({ target, within: step.within }, leftMs);
				if (!found.ok && found.containerGone) {
					seen = `0, ${found.why}`;
					return step.count === 0;
				}
				seen = found.ok || found.gone ? String(found.count) : found.why;
				return (found.ok || found.gone) && found.count === step.count;
			},
		);
		return `waitFor ${target} (${seen})`;
	}
	if (step.waitGone !== undefined) {
		const target = step.waitGone;
		let why = "";
		let note = "";
		await poll(
			step,
			() => `${target}: ${why}`,
			async (leftMs) => {
				const found = await cdp.find(
					{ target, within: step.within, nth: step.nth },
					leftMs,
				);
				why = found.ok ? "still there" : found.why;
				note = !found.ok && found.containerGone ? ` (${found.why})` : "";
				return !found.ok && (found.gone || Boolean(found.containerGone));
			},
		);
		return `waitGone ${target}${note}`;
	}
	if (step.wait !== undefined) {
		await sleep(step.wait);
		return `wait ${step.wait}`;
	}
	if (step.eval !== undefined) {
		const value = await cdp.evaluate(asExpression(step.eval), timeoutMs);
		return `eval → ${JSON.stringify(value)}`;
	}
	if (step.expect !== undefined) {
		const source = step.expect;
		let last = "";
		await poll(
			step,
			() => `expect failed: ${source} (last: ${last})`,
			async (leftMs) => {
				try {
					const value = await cdp.evaluate(asExpression(source), leftMs);
					last = `value ${JSON.stringify(value)}`;
					return Boolean(value);
				} catch (error) {
					const message = (error as Error).message;
					if (error instanceof ConnectionLost || /^SyntaxError/.test(message)) {
						throw error;
					}
					last = message;
					return false;
				}
			},
		);
		return `expect ${source}`;
	}
	if (step.read !== undefined) {
		const found = await locate(cdp, step, step.read, { nth: step.nth });
		return `read ${step.read} → ${JSON.stringify(found.text)}`;
	}
	if (step.list) {
		const found = await cdp.find({
			target: "",
			within: step.within,
			list: true,
		});
		if (!found.ok) throw new Error(`list: ${found.why}`);
		const hash = await cdp.evaluate("location.hash");
		return `list at ${hash}\n${found.text}`;
	}
	if (step.screenshot !== undefined) {
		const file = `${String(index + 1).padStart(2, "0")}-${step.screenshot}.png`;
		await screenshot(cdp, join(outDir, file));
		return `screenshot ${file}`;
	}
	throw new Error(`unknown step ${JSON.stringify(step)}`);
}

function parseArgs(args: string[]) {
	let source: string | undefined;
	let out: string | undefined;
	for (let i = 0; i < args.length; i++) {
		const arg = args[i] as string;
		if (arg === "--out") {
			out = args[++i];
			if (!out || out.startsWith("--")) {
				throw new Error("--out needs a directory");
			}
		} else if (arg.startsWith("--") || source !== undefined) {
			throw new Error(`unexpected argument ${arg}`);
		} else {
			source = arg;
		}
	}
	if (!source)
		throw new Error("usage: cdp-flow.ts <flow.json | -> [--out <dir>]");
	return { source, out };
}

function printConsoleErrors(cdp: Cdp) {
	for (const error of cdp.consoleErrors.slice(0, 10)) {
		console.log(`console.error: ${error.slice(0, 300)}`);
	}
}

async function printDiagnostics(cdp: Cdp, outDir: string) {
	const failed = join(outDir, "failed.png");
	const attempt = (what: string, run: () => Promise<void>) =>
		run().catch((error: Error) =>
			console.log(`(no ${what}: ${error.message})`),
		);
	await attempt("route", async () =>
		console.log(`at ${await cdp.evaluate("location.hash")}`),
	);
	await attempt("list of controls", async () => {
		const seen = await cdp.find({ target: "", list: true });
		console.log(`visible:\n${seen.ok ? seen.text : seen.why}`);
	});
	await attempt("screenshot", async () => {
		await screenshot(cdp, failed);
		console.log(`screenshot: ${failed}`);
	});
}

async function main() {
	const { source, out } = parseArgs(Bun.argv.slice(2));
	if (!PORT || !VITE_PORT) {
		throw new Error(
			"Set RENDERER_REMOTE_DEBUG_PORT to the port the app was started with. DESKTOP_VITE_PORT comes from the root .env: run from the repo root or set it.",
		);
	}
	const text =
		source === "-" ? await Bun.stdin.text() : await Bun.file(source).text();
	const flow: unknown = JSON.parse(text);
	const problems = checkFlow(flow);
	if (problems.length) {
		throw new Error(`The flow is not valid.\n${problems.join("\n")}`);
	}
	const steps = flow as Step[];
	const name = source === "-" ? "stdin" : basename(source, ".json");
	const outDir = resolve(
		out ?? join(import.meta.dir, "../../../plans/local/cdp-flow", name),
	);
	await mkdir(outDir, { recursive: true });
	for (const file of await readdir(outDir)) {
		if (file === "failed.png" || /^\d{2,}-[\w.-]+\.png$/.test(file)) {
			await rm(join(outDir, file), { force: true });
		}
	}

	const cdp = await Cdp.connect(PORT, VITE_PORT);
	console.log(`attached to ${cdp.url}`);
	const startedAt = performance.now();
	for (const [index, step] of steps.entries()) {
		const stepStartedAt = performance.now();
		const took = () =>
			`${((performance.now() - stepStartedAt) / 1000).toFixed(2)}s`;
		try {
			const line = await runStep(cdp, step, outDir, index);
			if (cdp.connectionLost) throw cdp.connectionLost;
			console.log(`ok   ${String(index + 1).padStart(2)}  ${took()}  ${line}`);
		} catch (error) {
			const label = `${String(index + 1).padStart(2)}  ${took()}  ${(error as Error).message}`;
			if (step.optional && !(error instanceof ConnectionLost)) {
				console.log(`skip ${label}`);
				continue;
			}
			console.log(`FAIL ${label}`);
			if (!cdp.connectionLost) await printDiagnostics(cdp, outDir);
			console.log(`${cdp.consoleErrors.length} console error(s)`);
			printConsoleErrors(cdp);
			cdp.close();
			process.exit(1);
		}
	}
	if (cdp.connectionLost) {
		console.log(`FAIL ${cdp.connectionLost.message}`);
		process.exit(1);
	}
	const seconds = ((performance.now() - startedAt) / 1000).toFixed(1);
	console.log(
		`PASS ${steps.length} steps in ${seconds}s, ${cdp.consoleErrors.length} console error(s), output in ${outDir}`,
	);
	printConsoleErrors(cdp);
	cdp.close();
	process.exit(0);
}

if (import.meta.main) {
	main().catch((error: Error) => {
		console.error(`FAIL: ${error.message}`);
		process.exit(1);
	});
}
