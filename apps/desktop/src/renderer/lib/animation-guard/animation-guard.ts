// Warning gate for animation cost. When it fails, fix the code or add an
// explicit bypass with a reason next to it:
//   animation-guard-allow <rule>: <reason>
// Do not weaken a rule to get green.

import ts from "@typescript/typescript6";

export interface SourceText {
	path: string;
	text: string;
}

export const RULES = {
	"looping-paint": {
		why: "A looping animation of this property runs layout or paint on the main thread on every frame, for as long as it is on screen.",
		fix: "Animate only transform, opacity, translate, rotate, scale or filter in a looping animation, or make it run once.",
	},
	"scroll-driven-paint": {
		why: "A scroll-driven animation of this property runs layout or paint on the main thread on every scroll frame.",
		fix: "Animate only transform, opacity, translate, rotate, scale or filter from the scroll timeline.",
	},
	"unused-keyframes": {
		why: "Nothing uses these keyframes, so they are dead animation code.",
		fix: "Delete the keyframes, or use them.",
	},
	"dead-stylesheet": {
		why: "Nothing imports this stylesheet, so its animations are dead code.",
		fix: "Delete the file, or import it where it is used.",
	},
	"animated-list": {
		why: "One indicator built from many separately animated elements multiplies the animation cost by the element count.",
		fix: "Animate one element (for example a mask, gradient or transform on the parent) instead of one per item.",
	},
	"looping-svg": {
		why: "Chromium does not run a transform animation of an SVG element on the compositor, so a spinning icon or <svg> recalculates style on the main thread on every frame. All looping classes stay off svg so one rule covers them.",
		fix: "Put the looping class on an HTML element around the svg: use SpinningIcon from @superset/ui/atoms/SpinningIcon.",
	},
	"masked-animation": {
		why: "A looping animation inside a masked element makes the GPU redraw the mask offscreen on every display frame, 120 times a second on a ProMotion screen.",
		fix: "Step the inner animation with steps() at 60 frames a second or less, or move the animated content out of the mask.",
	},
	"fast-state-timer": {
		why: "A timer under 1000 ms that sets React state re-renders the component many times per second to look animated.",
		fix: "Use a CSS animation, or tick at 1000 ms or slower, or update the DOM through a ref.",
	},
} as const;

export type RuleName = keyof typeof RULES;

export interface Finding {
	rule: RuleName;
	path: string;
	line: number;
	found: string;
}

export interface BypassError {
	path: string;
	line: number;
	problem: string;
}

const CHEAP_PROPERTIES = new Set([
	"transform",
	"opacity",
	"translate",
	"rotate",
	"scale",
	"filter",
]);
const KEYFRAME_META_PROPERTIES = new Set([
	"animation-timing-function",
	"animation-composition",
	"offset",
	"easing",
	"composite",
]);
// Tailwind's own keyframes live outside the scanned sources.
const BUILTIN_LOOPING_CLASSES = new Set(["spin", "ping", "pulse", "bounce"]);
const SVG_TAGS = new Set([
	"svg",
	"g",
	"path",
	"circle",
	"ellipse",
	"line",
	"polygon",
	"polyline",
	"rect",
	"text",
	"use",
]);
const ICON_MODULE =
	/^(lucide-react|react-icons(\/.*)?|@tabler\/icons-react|@radix-ui\/react-icons|@heroicons\/react(\/.*)?)$/;
const TIMER_APIS = new Set(["setTimeout", "setInterval", "setImmediate"]);

const MARKER =
	/animation-guard-allow(?:\s+([\w-]+))?(?:\s*:\s*(.*?))?\s*(?:\*\/\s*\}?|$)/;
const MIN_REASON_LENGTH = 10;

function lineAt(text: string, index: number) {
	let line = 1;
	for (let i = 0; i < index && i < text.length; i++)
		if (text.charCodeAt(i) === 10) line++;
	return line;
}

function blankComments(css: string) {
	return css.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
		comment.replace(/[^\n]/g, " "),
	);
}

function splitTopLevel(value: string, separator: "," | " ") {
	const parts: string[] = [];
	let depth = 0;
	let current = "";
	for (const char of value) {
		if (char === "(") depth++;
		if (char === ")") depth--;
		const splits = separator === "," ? char === "," : /\s/.test(char);
		if (splits && depth === 0) {
			if (current.trim()) parts.push(current.trim());
			current = "";
		} else current += char;
	}
	if (current.trim()) parts.push(current.trim());
	return parts;
}

interface AnimationLayer {
	name: string;
	looping: boolean;
}

function parseAnimationValue(value: string, names: Set<string>) {
	const layers: AnimationLayer[] = [];
	for (const layer of splitTopLevel(value, ",")) {
		const tokens = splitTopLevel(layer, " ");
		const name = tokens.find((token) => names.has(token));
		if (!name) continue;
		const looping = tokens.some(
			(token) =>
				token === "infinite" ||
				(/^\d*\.?\d+$/.test(token) && Number(token) > 1),
		);
		layers.push({ name, looping });
	}
	return layers;
}

function isLoopingCount(value: string) {
	return splitTopLevel(value, ",").some(
		(count) => count === "infinite" || Number(count) > 1,
	);
}

interface Keyframes {
	name: string;
	path: string;
	line: number;
	properties: Set<string>;
}

interface CssDeclaration {
	property: string;
	value: string;
	path: string;
	line: number;
	block: number;
}

interface ParsedCss {
	keyframes: Keyframes[];
	declarations: CssDeclaration[];
	tokens: { className: string; value: string; path: string; line: number }[];
}

function parseCss({ path, text }: SourceText): ParsedCss {
	const css = blankComments(text);
	const keyframes: Keyframes[] = [];
	const keyframeRanges: [number, number][] = [];
	for (const match of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
		const start = match.index + match[0].length;
		let depth = 1;
		let end = start;
		while (end < css.length && depth > 0) {
			if (css[end] === "{") depth++;
			if (css[end] === "}") depth--;
			end++;
		}
		const body = css.slice(start, end - 1);
		const properties = new Set<string>();
		for (const declaration of body.matchAll(
			/(?:^|[{;\s])(-{0,2}[a-zA-Z][\w-]*)\s*:(?![^;{}]*\{)/g,
		)) {
			const property = declaration[1].toLowerCase();
			if (!KEYFRAME_META_PROPERTIES.has(property)) properties.add(property);
		}
		keyframes.push({
			name: match[1],
			path,
			line: lineAt(text, match.index),
			properties,
		});
		keyframeRanges.push([match.index, end]);
	}

	const blockAt: number[] = new Array(css.length);
	const stack: number[] = [-1];
	for (let i = 0; i < css.length; i++) {
		if (css[i] === "{") stack.push(i);
		blockAt[i] = stack[stack.length - 1];
		if (css[i] === "}") stack.pop();
	}

	const inKeyframes = (index: number) =>
		keyframeRanges.some(([start, end]) => index >= start && index < end);
	const declarations: CssDeclaration[] = [];
	for (const match of css.matchAll(
		/(?<![\w-])(animation|animation-name|animation-iteration-count|animation-timeline)\s*:([^;{}]*)/g,
	)) {
		if (inKeyframes(match.index)) continue;
		declarations.push({
			property: match[1],
			value: match[2].trim(),
			path,
			line: lineAt(text, match.index),
			block: blockAt[match.index],
		});
	}

	const tokens: ParsedCss["tokens"] = [];
	for (const match of css.matchAll(/--animate-([\w-]+)\s*:([^;{}]*)/g)) {
		tokens.push({
			className: match[1],
			value: match[2].trim(),
			path,
			line: lineAt(text, match.index),
		});
	}
	return { keyframes, declarations, tokens };
}

function isStepped(animation: string) {
	return /(^|[\s,_])(steps\(|step-start|step-end)/.test(animation);
}

function isFullRateLoop(value: string, names: Set<string>) {
	return splitTopLevel(value, ",").some(
		(layer) =>
			!isStepped(layer) &&
			(parseAnimationValue(layer, names).some((entry) => entry.looping) ||
				/(^|\s)infinite(\s|$)/.test(layer)),
	);
}

const MASK_CLASS =
	/(?<![\w-])(?:\[(?:-webkit-)?mask(?:-image)?:|mask-(?:\[|linear|radial|conic|[xytrbl]-))/;
const CLASS_ATTRIBUTES = new Set(["className", "class"]);
const MASK_STYLE = new Set([
	"mask",
	"maskImage",
	"WebkitMask",
	"WebkitMaskImage",
]);

function hasMask(attributes: ts.JsxAttributes) {
	let found = false;
	walk(attributes, (node) => {
		if (found) return;
		const text = stringText(node);
		if (text !== undefined && MASK_CLASS.test(text)) found = true;
		if (
			ts.isPropertyAssignment(node) &&
			MASK_STYLE.has(propertyName(node) ?? "")
		)
			found = true;
	});
	return found;
}

function parseTs({ path, text }: SourceText) {
	return ts.createSourceFile(
		path,
		text,
		ts.ScriptTarget.Latest,
		true,
		path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
	);
}

function walk(node: ts.Node, visit: (node: ts.Node) => void) {
	visit(node);
	ts.forEachChild(node, (child) => walk(child, visit));
}

function stringText(node: ts.Node): string | undefined {
	if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
		return node.text;
	if (ts.isTemplateExpression(node))
		return (
			node.head.text +
			node.templateSpans.map((span) => `0ms${span.literal.text}`).join("")
		);
	return undefined;
}

const ARBITRARY_ANIMATE = /animate-\[([^\]\s]+)\]|\[animation:([^\]\s]+)\]/g;
const ANIMATE_CLASS = /(?<![\w-])animate-([a-z0-9-]+)(?![\w-[])/g;

function importedIconNames(source: ts.SourceFile) {
	const icons = new Set<string>();
	for (const statement of source.statements) {
		if (
			!ts.isImportDeclaration(statement) ||
			!ts.isStringLiteral(statement.moduleSpecifier) ||
			!statement.importClause ||
			!ICON_MODULE.test(statement.moduleSpecifier.text)
		)
			continue;
		const clause = statement.importClause;
		if (clause.name) icons.add(clause.name.text);
		if (clause.namedBindings && ts.isNamedImports(clause.namedBindings))
			for (const element of clause.namedBindings.elements)
				icons.add(element.name.text);
	}
	return icons;
}

function propertyName(node: ts.PropertyAssignment) {
	return ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)
		? node.name.text
		: undefined;
}

function numericValue(node: ts.Expression, source: ts.SourceFile) {
	const literal = (expression: ts.Expression) =>
		ts.isNumericLiteral(expression) ? Number(expression.text) : undefined;
	if (ts.isNumericLiteral(node)) return literal(node);
	if (!ts.isIdentifier(node)) return undefined;
	for (const statement of source.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		if (!(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
		for (const declaration of statement.declarationList.declarations) {
			if (
				ts.isIdentifier(declaration.name) &&
				declaration.name.text === node.text &&
				declaration.initializer
			)
				return literal(declaration.initializer);
		}
	}
	return undefined;
}

function moduleConstNames(source: ts.SourceFile) {
	const names = new Set<string>();
	for (const statement of source.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		if (!(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
		for (const declaration of statement.declarationList.declarations)
			if (ts.isIdentifier(declaration.name)) names.add(declaration.name.text);
	}
	return names;
}

function rootIdentifier(node: ts.Expression): string | undefined {
	if (ts.isIdentifier(node)) return node.text;
	if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
		return rootIdentifier(node.expression);
	if (ts.isParenthesizedExpression(node))
		return rootIdentifier(node.expression);
	return undefined;
}

function isFixedRepetition(
	receiver: ts.Expression,
	constants: Set<string>,
): boolean {
	if (ts.isArrayLiteralExpression(receiver)) return true;
	if (ts.isCallExpression(receiver) || ts.isNewExpression(receiver)) {
		const callee = receiver.expression.getText();
		return callee === "Array.from" || callee === "Array";
	}
	const root = rootIdentifier(receiver);
	return root !== undefined && constants.has(root);
}

function repetitionCallback(node: ts.CallExpression, constants: Set<string>) {
	const callee = node.expression;
	if (
		ts.isPropertyAccessExpression(callee) &&
		callee.name.text === "map" &&
		isFixedRepetition(callee.expression, constants)
	)
		return node.arguments[0];
	if (callee.getText() === "Array.from") return node.arguments[1];
	return undefined;
}

function isConditional(node: ts.Node, root: ts.Node) {
	for (let at = node.parent; at && at !== root; at = at.parent) {
		if (ts.isConditionalExpression(at) || ts.isIfStatement(at)) return true;
		if (
			ts.isBinaryExpression(at) &&
			[
				ts.SyntaxKind.AmpersandAmpersandToken,
				ts.SyntaxKind.BarBarToken,
				ts.SyntaxKind.QuestionQuestionToken,
			].includes(at.operatorToken.kind)
		)
			return true;
	}
	return false;
}

interface Marker {
	path: string;
	line: number;
	target: number;
	rule?: string;
	reason?: string;
	used: boolean;
}

function isCommentOnly(line: string) {
	const trimmed = line.trim();
	return (
		trimmed === "" ||
		trimmed.startsWith("//") ||
		trimmed.startsWith("/*") ||
		trimmed.startsWith("{/*") ||
		trimmed.startsWith("*") ||
		trimmed.endsWith("*/") ||
		trimmed.endsWith("*/}")
	);
}

function collectMarkers({ path, text }: SourceText) {
	const markers: Marker[] = [];
	const lines = text.split("\n");
	lines.forEach((content, index) => {
		const at = content.indexOf("animation-guard-allow");
		if (at === -1) return;
		const match = content.slice(at).match(MARKER);
		const before = content.slice(0, at).replace(/(\/\/|\/\*|\{\/\*)\s*$/, "");
		let target = index + 1;
		if (!before.trim()) {
			let next = index + 1;
			while (next < lines.length && isCommentOnly(lines[next])) next++;
			target = next + 1;
		}
		markers.push({
			path,
			line: index + 1,
			target,
			rule: match?.[1],
			reason: match?.[2]?.trim(),
			used: false,
		});
	});
	return markers;
}

const COMMENT = /\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm;
const IMPORT_SPECIFIER =
	/(?:^|[\s;])(?:@import\s+(?:url\(\s*)?|import\s*\(\s*|import\s+|from\s+)["']([^"']+)["']/gm;
const JSON_STRING = /"([^"]+)"/g;

function stylesheetSpecifiers(file: SourceText) {
	if (file.path.endsWith("package.json"))
		return [...file.text.matchAll(JSON_STRING)].map((match) => match[1]);
	const code = file.text.replace(COMMENT, "$1");
	return [...code.matchAll(IMPORT_SPECIFIER)].map((match) => match[1]);
}

function isStylesheetImported(path: string, context: SourceText[]) {
	const name = path.slice(path.lastIndexOf("/") + 1);
	return context.some(
		(file) =>
			file.path !== path &&
			stylesheetSpecifiers(file).some((specifier) => {
				const target = specifier.replace(/\?.*$/, "");
				return target === name || target.endsWith(`/${name}`);
			}),
	);
}

export function scanAnimationCost(
	targets: SourceText[],
	context: SourceText[] = targets,
) {
	const findings: Finding[] = [];
	const cssTargets = targets.filter((file) => file.path.endsWith(".css"));
	const tsTargets = targets.filter((file) => /\.tsx?$/.test(file.path));
	const parsedTargets = cssTargets.map(parseCss);
	const parsedContext = context
		.filter((file) => file.path.endsWith(".css"))
		.map(parseCss);

	const keyframes = new Map<string, Keyframes>();
	for (const parsed of [...parsedContext, ...parsedTargets])
		for (const entry of parsed.keyframes) keyframes.set(entry.name, entry);
	const names = new Set(keyframes.keys());
	const used = new Set<string>();

	const costly = (name: string) =>
		[...(keyframes.get(name)?.properties ?? [])].filter(
			(property) => !CHEAP_PROPERTIES.has(property),
		);
	const reportLoop = (
		name: string,
		path: string,
		line: number,
		rule: RuleName = "looping-paint",
	) => {
		const properties = costly(name);
		if (properties.length === 0) return;
		const kind = rule === "looping-paint" ? "looping" : "scroll-driven";
		findings.push({
			rule,
			path,
			line,
			found: `${kind} animation "${name}" changes ${properties.join(", ")}`,
		});
	};

	const loopingTokens = new Map<string, boolean>();
	const fullRateTokens = new Set<string>();
	const steppedTokens = new Set<string>();
	for (const parsed of [...parsedContext, ...parsedTargets])
		for (const token of parsed.tokens) {
			loopingTokens.set(
				token.className,
				parseAnimationValue(token.value, names).some((layer) => layer.looping),
			);
			(isFullRateLoop(token.value, names) ? fullRateTokens : steppedTokens).add(
				token.className,
			);
		}

	for (const parsed of parsedContext) {
		for (const declaration of parsed.declarations)
			for (const layer of parseAnimationValue(declaration.value, names))
				used.add(layer.name);
		if (parsed.tokens.length === 0) continue;
		for (const file of context) {
			if (!/\.(tsx?|css)$/.test(file.path) || !file.text.includes("animate-"))
				continue;
			for (const token of parsed.tokens)
				if (
					new RegExp(`(?<![\\w-])animate-${token.className}(?![\\w-])`).test(
						file.text,
					)
				)
					for (const layer of parseAnimationValue(token.value, names))
						used.add(layer.name);
		}
	}
	for (const file of context) {
		if (!/\.tsx?$/.test(file.path) || !file.text.includes("animat")) continue;
		for (const match of file.text.matchAll(ARBITRARY_ANIMATE))
			for (const layer of parseAnimationValue(
				(match[1] ?? match[2]).replaceAll("_", " "),
				names,
			))
				used.add(layer.name);
		for (const name of names)
			if (
				new RegExp(`animation(?:Name)?\\s*:\\s*[\`"']${name}[\\s\`"']`).test(
					file.text,
				)
			)
				used.add(name);
	}

	for (const parsed of parsedTargets) {
		const byBlock = new Map<number, CssDeclaration[]>();
		for (const declaration of parsed.declarations)
			byBlock.set(declaration.block, [
				...(byBlock.get(declaration.block) ?? []),
				declaration,
			]);
		for (const declaration of parsed.declarations) {
			const siblings = byBlock.get(declaration.block) ?? [];
			const scrollDriven = siblings.some(
				(sibling) =>
					sibling.property === "animation-timeline" &&
					!/^(auto|none)$/.test(sibling.value),
			);
			const loopingCount = siblings.some(
				(sibling) =>
					sibling.property === "animation-iteration-count" &&
					isLoopingCount(sibling.value),
			);
			if (
				declaration.property !== "animation" &&
				declaration.property !== "animation-name"
			)
				continue;
			for (const layer of parseAnimationValue(declaration.value, names)) {
				if (scrollDriven)
					reportLoop(
						layer.name,
						declaration.path,
						declaration.line,
						"scroll-driven-paint",
					);
				else if (layer.looping || loopingCount)
					reportLoop(layer.name, declaration.path, declaration.line);
			}
		}
		for (const token of parsed.tokens)
			for (const layer of parseAnimationValue(token.value, names))
				if (layer.looping) reportLoop(layer.name, token.path, token.line);
	}

	for (const file of cssTargets) {
		const parsed = parseCss(file);
		if (parsed.keyframes.length === 0) continue;
		if (!isStylesheetImported(file.path, context)) {
			findings.push({
				rule: "dead-stylesheet",
				path: file.path,
				line: parsed.keyframes[0].line,
				found: `stylesheet with keyframes ${parsed.keyframes.map((entry) => `"${entry.name}"`).join(", ")} that no file imports`,
			});
			continue;
		}
		for (const entry of parsed.keyframes)
			if (!used.has(entry.name))
				findings.push({
					rule: "unused-keyframes",
					path: entry.path,
					line: entry.line,
					found: `keyframes "${entry.name}" that nothing uses`,
				});
	}

	for (const file of tsTargets) {
		const source = parseTs(file);
		const constants = moduleConstNames(source);
		const iconImports = importedIconNames(source);
		const isSvgElement = (tag: ts.JsxTagNameExpression) => {
			if (!ts.isIdentifier(tag)) return false;
			const name = tag.text;
			return (
				SVG_TAGS.has(name) ||
				iconImports.has(name) ||
				(name.endsWith("Icon") && name !== "SpinningIcon")
			);
		};
		const lineOf = (node: ts.Node) =>
			source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
		const loopingClassIn = (text: string) => {
			for (const match of text.matchAll(ARBITRARY_ANIMATE))
				if (
					parseAnimationValue(
						(match[1] ?? match[2]).replaceAll("_", " "),
						names,
					).some((layer) => layer.looping) ||
					/(^|_)infinite(_|$)/.test(match[1] ?? match[2])
				)
					return match[0];
			for (const match of text.matchAll(ANIMATE_CLASS))
				if (
					loopingTokens.get(match[1]) ||
					BUILTIN_LOOPING_CLASSES.has(match[1])
				)
					return match[0];
			return undefined;
		};

		const fullRateLoopIn = (text: string) => {
			for (const match of text.matchAll(ARBITRARY_ANIMATE))
				if (isFullRateLoop((match[1] ?? match[2]).replaceAll("_", " "), names))
					return match[0];
			for (const match of text.matchAll(ANIMATE_CLASS))
				if (
					(fullRateTokens.has(match[1]) && !steppedTokens.has(match[1])) ||
					(!loopingTokens.has(match[1]) &&
						BUILTIN_LOOPING_CLASSES.has(match[1]))
				)
					return match[0];
			return undefined;
		};

		walk(source, (node) => {
			if (ts.isJsxElement(node) && hasMask(node.openingElement.attributes)) {
				const reported = new Set<ts.Node>();
				for (const child of node.children)
					walk(child, (inner) => {
						const attributes = ts.isJsxElement(inner)
							? inner.openingElement.attributes
							: ts.isJsxSelfClosingElement(inner)
								? inner.attributes
								: undefined;
						if (!attributes || reported.has(inner)) return;
						for (const attribute of attributes.properties) {
							if (
								!ts.isJsxAttribute(attribute) ||
								!attribute.initializer ||
								!CLASS_ATTRIBUTES.has(attribute.name.getText(source))
							)
								continue;
							walk(attribute.initializer, (part) => {
								const text = stringText(part);
								const looping =
									text === undefined ? undefined : fullRateLoopIn(text);
								if (!looping || reported.has(inner)) return;
								reported.add(inner);
								findings.push({
									rule: "masked-animation",
									path: file.path,
									line: lineOf(part),
									found: `"${looping}" runs at the display frame rate inside a masked element`,
								});
							});
						}
					});
			}

			const text = stringText(node);
			if (text !== undefined) {
				for (const match of text.matchAll(ARBITRARY_ANIMATE))
					for (const layer of parseAnimationValue(
						(match[1] ?? match[2]).replaceAll("_", " "),
						names,
					))
						if (layer.looping) reportLoop(layer.name, file.path, lineOf(node));
				const parent = node.parent;
				if (
					parent &&
					ts.isPropertyAssignment(parent) &&
					parent.initializer === node &&
					(propertyName(parent) === "animation" ||
						propertyName(parent) === "animationName")
				) {
					const iterations = ts.isObjectLiteralExpression(parent.parent)
						? parent.parent.properties.find(
								(property): property is ts.PropertyAssignment =>
									ts.isPropertyAssignment(property) &&
									propertyName(property) === "animationIterationCount",
							)
						: undefined;
					const loopingCount =
						iterations !== undefined &&
						isLoopingCount(
							stringText(iterations.initializer) ??
								iterations.initializer.getText(source),
						);
					for (const layer of parseAnimationValue(text, names))
						if (layer.looping || loopingCount)
							reportLoop(layer.name, file.path, lineOf(node));
				}
			}

			if (
				(ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
				isSvgElement(node.tagName)
			) {
				for (const attribute of node.attributes.properties) {
					if (
						!ts.isJsxAttribute(attribute) ||
						attribute.name.getText(source) !== "className" ||
						!attribute.initializer
					)
						continue;
					walk(attribute.initializer, (child) => {
						const text = stringText(child);
						const looping =
							text === undefined ? undefined : loopingClassIn(text);
						if (looping)
							findings.push({
								rule: "looping-svg",
								path: file.path,
								line: lineOf(child),
								found: `"${looping}" on the svg element <${node.tagName.getText(source)}>`,
							});
					});
				}
			}

			if (!ts.isCallExpression(node)) return;
			const callee = node.expression;

			if (
				ts.isPropertyAccessExpression(callee) &&
				callee.name.text === "animate" &&
				node.arguments.length >= 2
			) {
				const [frames, options] = node.arguments;
				const infinite =
					ts.isObjectLiteralExpression(options) &&
					options.properties.some(
						(property) =>
							ts.isPropertyAssignment(property) &&
							propertyName(property) === "iterations" &&
							(property.initializer.getText(source) === "Infinity" ||
								Number(property.initializer.getText(source)) > 1),
					);
				if (infinite) {
					const properties = new Set<string>();
					walk(frames, (child) => {
						if (ts.isPropertyAssignment(child)) {
							const name = propertyName(child);
							if (name) properties.add(name);
						}
					});
					const costlyProperties = [...properties]
						.map((name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`))
						.filter(
							(name) =>
								!CHEAP_PROPERTIES.has(name) &&
								!KEYFRAME_META_PROPERTIES.has(name),
						);
					if (costlyProperties.length > 0)
						findings.push({
							rule: "looping-paint",
							path: file.path,
							line: lineOf(node),
							found: `looping element.animate() changes ${costlyProperties.join(", ")}`,
						});
				}
			}

			const callback = repetitionCallback(node, constants);
			if (callback) {
				walk(callback, (child) => {
					const text = stringText(child);
					if (text === undefined || isConditional(child, callback)) return;
					const looping = loopingClassIn(text);
					if (looping)
						findings.push({
							rule: "animated-list",
							path: file.path,
							line: lineOf(child),
							found: `"${looping}" on an element repeated by a loop`,
						});
				});
			}

			const calleeText = callee.getText(source);
			if (
				(calleeText === "setInterval" || calleeText === "window.setInterval") &&
				node.arguments.length >= 2
			) {
				const [tick, delay] = node.arguments;
				const ms = numericValue(delay, source);
				if (
					ms !== undefined &&
					ms < 1000 &&
					(ts.isArrowFunction(tick) || ts.isFunctionExpression(tick))
				) {
					let setter: string | undefined;
					walk(tick.body, (child) => {
						if (
							!setter &&
							ts.isCallExpression(child) &&
							ts.isIdentifier(child.expression) &&
							/^set[A-Z]/.test(child.expression.text) &&
							!TIMER_APIS.has(child.expression.text)
						)
							setter = child.expression.text;
					});
					if (setter)
						findings.push({
							rule: "fast-state-timer",
							path: file.path,
							line: lineOf(node),
							found: `setInterval every ${ms} ms that calls ${setter}()`,
						});
				}
			}
		});
	}

	const unique = new Map<string, Finding>();
	for (const finding of findings)
		unique.set(
			`${finding.rule}|${finding.path}|${finding.line}|${finding.found}`,
			finding,
		);
	return applyBypasses([...unique.values()], targets);
}

function applyBypasses(findings: Finding[], targets: SourceText[]) {
	const markers = targets.flatMap(collectMarkers);
	const errors: BypassError[] = [];
	const remaining: Finding[] = [];
	for (const marker of markers) {
		if (!marker.rule || !(marker.rule in RULES))
			errors.push({
				path: marker.path,
				line: marker.line,
				problem: `The bypass names no known rule. Write "animation-guard-allow <rule>: <reason>" with one of: ${Object.keys(RULES).join(", ")}.`,
			});
		else if (!marker.reason || marker.reason.length < MIN_REASON_LENGTH)
			errors.push({
				path: marker.path,
				line: marker.line,
				problem: `The bypass for "${marker.rule}" has no reason. Write why this cost is acceptable after the colon: "animation-guard-allow ${marker.rule}: <reason>".`,
			});
	}
	const valid = markers.filter(
		(marker) =>
			marker.rule &&
			marker.rule in RULES &&
			marker.reason &&
			marker.reason.length >= MIN_REASON_LENGTH,
	);
	for (const finding of findings) {
		const marker = valid.find(
			(candidate) =>
				candidate.path === finding.path &&
				candidate.rule === finding.rule &&
				candidate.target === finding.line,
		);
		if (marker) marker.used = true;
		else remaining.push(finding);
	}
	for (const marker of valid)
		if (!marker.used)
			errors.push({
				path: marker.path,
				line: marker.line,
				problem: `The bypass for "${marker.rule}" matches nothing on the next code line. The problem is gone or moved. Delete this bypass (or move it to the line above the code it is for).`,
			});
	return { findings: remaining, bypassErrors: errors };
}

export function formatReport(
	result: ReturnType<typeof scanAnimationCost>,
): string {
	const parts: string[] = [];
	for (const finding of result.findings) {
		const rule = RULES[finding.rule];
		parts.push(
			[
				`[${finding.rule}] ${finding.path}:${finding.line}`,
				`  Found:  ${finding.found}.`,
				`  Why:    ${rule.why}`,
				`  Fix:    ${rule.fix}`,
				`  Bypass: if the cost is acceptable, put this comment on the line above it:`,
				`          animation-guard-allow ${finding.rule}: <why this is acceptable>`,
			].join("\n"),
		);
	}
	for (const error of result.bypassErrors)
		parts.push(
			[`[bypass] ${error.path}:${error.line}`, `  ${error.problem}`].join("\n"),
		);
	if (parts.length === 0) return "";
	return [
		`Animation guard: ${parts.length} problem(s). Rules: apps/desktop/src/renderer/lib/animation-guard/animation-guard.ts`,
		...parts,
	].join("\n\n");
}
