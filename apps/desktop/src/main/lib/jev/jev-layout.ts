import type { JevTab } from "./jev-types";

type JevPane = JevTab["panes"][number];

interface RowSpec {
	count?: number;
	place?: "top" | "bottom";
	kinds: string[];
}

const MAX_PER_ROW = 6;
const MAX_ROWS = 6;

const NUMBER_WORDS = [
	"one",
	"two",
	"three",
	"four",
	"five",
	"six",
	"seven",
	"eight",
];
const TOP_WORDS = ["top", "upper", "above"];
const BOTTOM_WORDS = ["bottom", "below", "under", "lower", "down"];
const KIND_WORDS: Record<string, string> = {
	terminal: "terminal",
	terminals: "terminal",
	browser: "browser",
	browsers: "browser",
	files: "files",
	changes: "diff",
	diff: "diff",
	chat: "agent",
	chats: "agent",
	agent: "agent",
	agents: "agent",
};

const tokens = (text: string): string[] =>
	text.toLowerCase().match(/[a-z]+|\d+/g) ?? [];

function numberOf(token: string): number | undefined {
	if (/^\d+$/.test(token)) return Number(token);
	const index = NUMBER_WORDS.indexOf(token);
	return index === -1 ? undefined : index + 1;
}

const clamp = (count: number, max: number) => Math.max(1, Math.min(max, count));

function fits(pane: JevPane, kind: string): boolean {
	if (kind === "agent") return pane.agent !== undefined;
	if (kind === "terminal") return pane.kind === "terminal" && !pane.agent;
	return pane.kind === kind || pane.agent === kind;
}

/** An even grid for this many panes, widest rows first. */
function gridRows(paneCount: number): number[] {
	const columns = Math.ceil(Math.sqrt(paneCount));
	const rows: number[] = [];
	for (let left = paneCount; left > 0; left -= columns) {
		rows.push(Math.min(columns, left));
	}
	return rows;
}

/** One spec per "2 on top", "terminal below" or bare number in the command. */
function rowSpecs(command: string, agents: string[]): RowSpec[] {
	const specs: RowSpec[] = [];
	for (const part of command.toLowerCase().split(/,|;|\band\b|\bwith\b/)) {
		let spec: RowSpec = { kinds: [] };
		const push = () => {
			if (spec.count !== undefined || spec.place) specs.push(spec);
		};
		for (const token of tokens(part)) {
			const count = numberOf(token);
			if (count !== undefined) {
				push();
				spec = { count, kinds: [] };
			} else if (TOP_WORDS.includes(token)) spec.place = "top";
			else if (BOTTOM_WORDS.includes(token)) spec.place = "bottom";
			else if (KIND_WORDS[token]) spec.kinds.push(KIND_WORDS[token]);
			else if (agents.includes(token)) spec.kinds.push(token);
		}
		push();
	}
	const order = { top: 0, none: 1, bottom: 2 };
	return specs
		.map((spec, index) => ({ spec, index }))
		.sort(
			(a, b) =>
				order[a.spec.place ?? "none"] - order[b.spec.place ?? "none"] ||
				a.index - b.index,
		)
		.map(({ spec }) => spec);
}

export type LayoutShape = "columns" | "stack" | "grid";

/** Rows of pane ids, top to bottom; null stands for a new terminal. */
export type LayoutRows = (string | null)[][];

export function shapeRows(shape: LayoutShape, panes: JevPane[]): LayoutRows {
	const ids = panes.map((pane) => pane.id);
	if (shape === "columns") return [ids];
	if (shape === "stack") return ids.map((id) => [id]);
	const rows: LayoutRows = [];
	for (const width of gridRows(ids.length)) {
		rows.push(ids.splice(0, width));
	}
	return rows;
}

/**
 * Reads a layout out of a command: "2 on top, 1 at the bottom", "3 columns",
 * "2x2 grid", "stack them", "terminal at the bottom". Null when the command
 * names no shape this understands.
 */
export function parseLayout(
	command: string,
	panes: JevPane[],
): LayoutRows | null {
	const text = command.toLowerCase();
	const said = tokens(text);

	const grid = text.match(/(\d)\s*(?:x|by)\s*(\d)/);
	if (grid) {
		const columns = clamp(Number(grid[1]), MAX_PER_ROW);
		const rows = clamp(Number(grid[2]), MAX_ROWS);
		return fill(
			Array.from({ length: rows }, () => ({ count: columns, kinds: [] })),
			panes,
		);
	}

	const counted = said.findIndex((token) => numberOf(token) !== undefined);
	const unit = said[counted + 1];
	const count = numberOf(said[counted] ?? "");
	if (
		count !== undefined &&
		["columns", "column", "cols"].includes(unit ?? "")
	) {
		return fill([{ count: clamp(count, MAX_PER_ROW), kinds: [] }], panes);
	}
	if (count !== undefined && ["rows", "row"].includes(unit ?? "")) {
		return fill(
			Array.from({ length: clamp(count, MAX_ROWS) }, () => ({
				count: 1,
				kinds: [],
			})),
			panes,
		);
	}

	const agents = [...new Set(panes.flatMap((pane) => pane.agent ?? []))];
	const specs = rowSpecs(command, agents).slice(0, MAX_ROWS);
	if (specs.length > 0) return fill(specs, panes);

	if (said.some((token) => ["stack", "stacked", "vertical"].includes(token))) {
		return shapeRows("stack", panes);
	}
	if (
		text.includes("side by side") ||
		said.some((token) => ["columns", "horizontal"].includes(token))
	) {
		return shapeRows("columns", panes);
	}
	if (said.includes("grid")) return shapeRows("grid", panes);
	return null;
}

/** Puts the tab's panes into the rows; cells left over become new terminals. */
function fill(specs: RowSpec[], panes: JevPane[]): LayoutRows {
	const pool = [...panes];
	const take = (kind?: string) => {
		const index = kind ? pool.findIndex((pane) => fits(pane, kind)) : 0;
		return index === -1 ? undefined : pool.splice(index, 1)[0];
	};

	// Rows that name a kind of pane get first pick of the panes of that kind.
	const rows = specs.map((spec) => {
		const matching = pool.filter((pane) =>
			spec.kinds.some((kind) => fits(pane, kind)),
		).length;
		const width = clamp(spec.count ?? Math.max(matching, 1), MAX_PER_ROW);
		const cells: (string | null | undefined)[] = [];
		for (const kind of spec.kinds) {
			while (cells.length < width) {
				const pane = take(kind);
				if (!pane) break;
				cells.push(pane.id);
			}
		}
		// A row asked to hold terminals gets new ones rather than other panes.
		const filler = spec.kinds.includes("terminal") ? null : undefined;
		while (cells.length < width) cells.push(filler);
		return cells;
	});

	const filled: LayoutRows = rows.map((cells) =>
		cells.map((cell) => (cell === undefined ? (take()?.id ?? null) : cell)),
	);

	// Panes the layout has no cell for stay in the tab: above rows that were
	// all placed at the bottom, otherwise at the end of the last row.
	const rest = pool.map((pane) => pane.id);
	if (rest.length === 0) return filled;
	if (specs.every((spec) => spec.place === "bottom")) return [rest, ...filled];
	const last = filled.at(-1);
	if (last) last.push(...rest);
	return filled;
}
