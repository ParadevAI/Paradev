export interface MdxElement {
	name: string;
	attributes: Record<string, string>;
	children: string;
}

export type MdxComponentRenderer = (element: MdxElement) => string;

export interface MdxToMarkdownOptions {
	components?: Record<string, MdxComponentRenderer>;
	/** Origin for root-relative links and media, for example https://example.com. */
	baseUrl?: string;
	/** Returns the text for a `{expression}` in prose. Undefined keeps the source. */
	resolveExpression?: (source: string) => string | undefined;
	/**
	 * Runs on prose only, never on code. `lineStart` is the output already on
	 * the line where the prose begins, for example a heading marker and its
	 * inline code.
	 */
	transformProse?: (prose: string, lineStart: string) => string;
}

interface ElementNode {
	type: "element";
	name: string;
	attributes: Record<string, string>;
	children: Node[];
	source: string;
}

type Node =
	| { type: "text"; value: string }
	| { type: "code"; value: string }
	| { type: "expression"; value: string; source: string }
	| ElementNode;

const VOID_ELEMENTS = new Set(["br", "hr", "img", "source", "input"]);
const ESM_LINE =
	/^(?:import\s+(?:[^"'\n]+\s+from\s+)?["'][^"'\n]+["']|export\s+(?:const|let|var|default|function)\b[^\n]*);?[ \t]*$/;

function decodeEntities(value: string): string {
	return value
		.replace(/&#x([0-9a-f]+);/gi, (_match, hex) =>
			String.fromCodePoint(Number.parseInt(hex, 16)),
		)
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&amp;/g, "&");
}

function balancedEnd(source: string, start: number): number {
	let depth = 0;
	for (let index = start; index < source.length; index++) {
		const char = source[index];
		if (char === '"' || char === "'" || char === "`") {
			const close = source.indexOf(char, index + 1);
			if (close === -1) return -1;
			index = close;
		} else if (char === "{") depth++;
		else if (char === "}" && --depth === 0) return index;
	}
	return -1;
}

function expressionValue(expression: string): string {
	return /^(["'`])([^"'`$]*)\1$/.exec(expression)?.[2] ?? expression;
}

function readOpenTag(
	source: string,
	start: number,
): { element: ElementNode; end: number; selfClosing: boolean } | undefined {
	const name = /^<([A-Za-z][\w.-]*)/.exec(source.slice(start, start + 80));
	if (!name?.[1]) return undefined;
	const attributes: Record<string, string> = {};
	let index = start + name[0].length;
	while (index < source.length) {
		const rest = source.slice(index, index + 200);
		const space = /^\s+/.exec(rest);
		if (space) {
			index += space[0].length;
			continue;
		}
		const selfClosing = rest.startsWith("/>");
		if (selfClosing || rest.startsWith(">")) {
			const end = index + (selfClosing ? 2 : 1);
			return {
				element: {
					type: "element",
					name: name[1],
					attributes,
					children: [],
					source: source.slice(start, end),
				},
				end,
				selfClosing: selfClosing || VOID_ELEMENTS.has(name[1]),
			};
		}
		const attribute = /^([A-Za-z_][\w:.-]*)(=)?/.exec(rest);
		if (!attribute?.[1]) return undefined;
		index += attribute[0].length;
		if (!attribute[2]) {
			attributes[attribute[1]] = "true";
			continue;
		}
		const quote = source[index];
		if (quote === '"' || quote === "'") {
			const close = source.indexOf(quote, index + 1);
			if (close === -1) return undefined;
			attributes[attribute[1]] = decodeEntities(source.slice(index + 1, close));
			index = close + 1;
		} else if (quote === "{") {
			const close = balancedEnd(source, index);
			if (close === -1) return undefined;
			attributes[attribute[1]] = expressionValue(
				source.slice(index + 1, close).trim(),
			);
			index = close + 1;
		} else return undefined;
	}
	return undefined;
}

function closingRun(source: string, run: string, from: number): number {
	let index = source.indexOf(run, from);
	while (index !== -1) {
		let end = index;
		while (source[end] === "`") end++;
		if (end - index === run.length) return index;
		index = source.indexOf(run, end);
	}
	return -1;
}

function parse(source: string, expressions: boolean): Node[] {
	const root: Node[] = [];
	const stack: ElementNode[] = [];
	let text = "";
	const siblings = () => stack.at(-1)?.children ?? root;
	const flush = () => {
		if (text) siblings().push({ type: "text", value: text });
		text = "";
	};
	const code = (value: string) => {
		flush();
		siblings().push({ type: "code", value });
	};
	const unwrap = () => {
		const unclosed = stack.pop();
		if (!unclosed) return;
		const parent = siblings();
		parent.splice(
			parent.indexOf(unclosed),
			1,
			{ type: "text", value: unclosed.source },
			...unclosed.children,
		);
	};

	let index = 0;
	while (index < source.length) {
		if (index === 0 || source[index - 1] === "\n") {
			const newline = source.indexOf("\n", index);
			const line = source.slice(index, newline === -1 ? undefined : newline);
			const fence = /^[ \t]*(`{3,}|~{3,})/.exec(line)?.[1];
			if (fence) {
				const close = new RegExp(
					`\\n[ \\t]*${fence[0]}{${fence.length},}[ \\t]*(?=\\n|$)`,
				).exec(source.slice(index + line.length));
				const end = close
					? index + line.length + close.index + close[0].length
					: source.length;
				code(source.slice(index, end));
				index = end;
				continue;
			}
			if (stack.length === 0 && ESM_LINE.test(line)) {
				index += line.length;
				continue;
			}
		}

		const char = source[index];
		if (char === "`") {
			const run = /^`+/.exec(source.slice(index, index + 20))?.[0] ?? "`";
			const close = closingRun(source, run, index + run.length);
			if (close !== -1 && !source.slice(index, close).includes("\n\n")) {
				code(source.slice(index, close + run.length));
				index = close + run.length;
			} else {
				text += run;
				index += run.length;
			}
			continue;
		}
		if (source.startsWith("{/*", index)) {
			const close = source.indexOf("*/}", index);
			if (close !== -1) {
				index = close + 3;
				continue;
			}
		}
		if (expressions && char === "{") {
			const close = balancedEnd(source, index);
			const inner = close === -1 ? "" : source.slice(index + 1, close);
			if (inner.trim() && !inner.includes("\n")) {
				flush();
				siblings().push({
					type: "expression",
					value: inner.trim(),
					source: source.slice(index, close + 1),
				});
				index = close + 1;
				continue;
			}
		}
		if (source.startsWith("</", index)) {
			const close = /^<\/([A-Za-z][\w.-]*)\s*>/.exec(
				source.slice(index, index + 80),
			);
			const depth = close
				? stack.map((element) => element.name).lastIndexOf(close[1] ?? "")
				: -1;
			if (close && depth !== -1) {
				flush();
				while (stack.length > depth + 1) unwrap();
				stack.pop();
				index += close[0].length;
				continue;
			}
		}
		if (char === "<") {
			const open = readOpenTag(source, index);
			if (open) {
				flush();
				siblings().push(open.element);
				if (!open.selfClosing) stack.push(open.element);
				index = open.end;
				continue;
			}
		}
		text += char;
		index++;
	}
	flush();
	while (stack.length > 0) unwrap();
	return root;
}

function dedent(value: string): string {
	const lines = value
		.replace(/^(?:[ \t]*\n)+/, "")
		.replace(/\s+$/, "")
		.split("\n");
	const indents = lines
		.filter((line) => line.trim())
		.map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0);
	const indent = indents.length ? Math.min(...indents) : 0;
	return lines.map((line) => line.slice(indent)).join("\n");
}

function tidyProse(markdown: string): string {
	const lines: string[] = [];
	let fence: string | undefined;
	let blank = 0;
	for (const line of markdown.split("\n")) {
		const marker = /^[ \t]*(`{3,}|~{3,})/.exec(line)?.[1];
		if (fence) {
			lines.push(line);
			if (
				marker &&
				marker[0] === fence[0] &&
				marker.length >= fence.length &&
				!line.replace(/^[ \t]*[`~]+/, "").trim()
			)
				fence = undefined;
			continue;
		}
		if (marker) {
			fence = marker;
			blank = 0;
			lines.push(line);
			continue;
		}
		const trimmed = line.replace(/[ \t]+$/, "");
		blank = trimmed ? 0 : blank + 1;
		if (blank < 2) lines.push(trimmed);
	}
	return lines.join("\n").trim();
}

function inline(value: string): string {
	return value.replace(/\s+/g, " ").trim();
}

function tableRows(nodes: Node[]): ElementNode[] {
	return nodes.flatMap((node) =>
		node.type !== "element"
			? []
			: node.name === "tr"
				? [node]
				: tableRows(node.children),
	);
}

export function mdxToMarkdown(
	source: string,
	options: MdxToMarkdownOptions = {},
): string {
	const {
		components = {},
		baseUrl,
		resolveExpression,
		transformProse,
	} = options;
	const absolute = (href: string | undefined) =>
		href && baseUrl && /^\/(?!\/)/.test(href) ? `${baseUrl}${href}` : href;

	const renderText = (value: string, lineStart: string) => {
		const prose = transformProse ? transformProse(value, lineStart) : value;
		return baseUrl ? prose.replace(/\]\(\/(?!\/)/g, `](${baseUrl}/`) : prose;
	};

	const unwrap = (element: ElementNode) => {
		const children = render(element.children);
		return element.source.includes("\n") || children.includes("\n")
			? dedent(children)
			: children;
	};
	const phrase = (element: ElementNode) => inline(render(element.children));
	const block = (element: ElementNode) => dedent(render(element.children));

	const html: Record<string, (element: ElementNode) => string> = {
		a: (element) => {
			const href = absolute(element.attributes.href);
			return href ? `[${phrase(element)}](${href})` : phrase(element);
		},
		strong: (element) => `**${phrase(element)}**`,
		b: (element) => `**${phrase(element)}**`,
		em: (element) => `*${phrase(element)}*`,
		i: (element) => `*${phrase(element)}*`,
		code: (element) => `\`${phrase(element)}\``,
		br: () => "\n",
		hr: () => "\n\n---\n\n",
		img: (element) =>
			element.attributes.src
				? `![${element.attributes.alt ?? ""}](${absolute(element.attributes.src)})`
				: "",
		blockquote: (element) =>
			block(element)
				.split("\n")
				.map((line) => (line ? `> ${line}` : ">"))
				.join("\n"),
		video: (element) => {
			const src =
				element.attributes.src ??
				element.children.find(
					(node): node is ElementNode =>
						node.type === "element" && node.name === "source",
				)?.attributes.src;
			const label =
				element.attributes["aria-label"] ?? element.attributes.title;
			return src ? `[Video${label ? `: ${label}` : ""}](${absolute(src)})` : "";
		},
		table: (element) => {
			const [header, ...body] = tableRows(element.children).map((row) =>
				row.children
					.filter(
						(node): node is ElementNode =>
							node.type === "element" &&
							(node.name === "td" || node.name === "th"),
					)
					.map((cell) => phrase(cell).replace(/\|/g, "\\|")),
			);
			if (!header?.length) return "";
			return [header, header.map(() => "---"), ...body]
				.map((row) => `| ${row.join(" | ")} |`)
				.join("\n");
		},
	};

	function render(nodes: Node[]): string {
		let output = "";
		for (const node of nodes) {
			if (node.type === "code") {
				output += node.value;
				continue;
			}
			if (node.type === "expression") {
				output += resolveExpression?.(node.value) ?? node.source;
				continue;
			}
			if (node.type === "text") {
				output += renderText(
					node.value,
					output.slice(output.lastIndexOf("\n") + 1),
				);
				continue;
			}
			const component = components[node.name];
			const rendered = component
				? component({
						name: node.name,
						attributes: node.attributes,
						children: block(node),
					})
				: (html[node.name]?.(node) ?? unwrap(node));
			const indent = /(?:^|\n)([ \t]*)$/.exec(output)?.[1] ?? "";
			output += rendered.replace(/\n(?=[^\n])/g, `\n${indent}`);
		}
		return output;
	}

	return tidyProse(render(parse(source, resolveExpression !== undefined)));
}
