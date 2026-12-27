import { describe, expect, test } from "bun:test";
import {
	formatReport,
	type RuleName,
	type SourceText,
	scanAnimationCost,
} from "./animation-guard";

const ALLOW = "animation-guard-allow";
const REASON = "known cost, accepted for this test case";

const keyframesCss = (name: string, body: string): SourceText => ({
	path: "src/motion.css",
	text: `@keyframes ${name} {\n\tto {\n\t\t${body}\n\t}\n}\n`,
});
const importer: SourceText = {
	path: "src/Root.tsx",
	text: 'import "./motion.css";\nimport "./widget.css";\n',
};

function scan(files: SourceText[]) {
	return scanAnimationCost(files, [...files, importer]);
}

function rules(files: SourceText[]) {
	const result = scan(files);
	return {
		findings: result.findings.map((finding) => finding.rule),
		bypassErrors: result.bypassErrors.length,
	};
}

interface Case {
	rule: RuleName;
	bad: SourceText[];
	good: SourceText[];
	// The bad sample with "{marker}" on the line above the flagged code.
	bypassed: (marker: string) => SourceText[];
}

const ARC = keyframesCss("arc", "stroke-dashoffset: -100;");
const SPIN = keyframesCss("spin-it", "transform: rotate(360deg);");

const cssUse = (animation: string, marker = ""): SourceText => ({
	path: "src/widget.css",
	text: `.arc {\n${marker ? `\t/* ${marker} */\n` : ""}\tanimation: ${animation};\n}\n`,
});

const SWEEP_CSS: SourceText = {
	path: "src/motion.css",
	text: "@theme {\n\t--animate-sweep: sweep 1s linear infinite;\n\t--animate-sweep-stepped: sweep 1s steps(20) infinite;\n}\n@keyframes sweep {\n\tto {\n\t\ttransform: translateX(100%);\n\t}\n}\n",
};

const maskedSweep = (inner: string, marker = ""): SourceText => ({
	path: "src/Sweep.tsx",
	text: `export const Sweep = () => (\n\t<span className="[mask-image:linear-gradient(90deg,#0000,#000)]">\n${marker ? `\t\t{/* ${marker} */}\n` : ""}\t\t<span className="${inner}" />\n\t</span>\n);\n`,
});

const CASES: Case[] = [
	{
		rule: "looping-paint",
		bad: [ARC, cssUse("arc 2s linear infinite")],
		good: [SPIN, cssUse("spin-it 2s linear infinite")],
		bypassed: (marker) => [ARC, cssUse("arc 2s linear infinite", marker)],
	},
	{
		rule: "looping-paint",
		bad: [
			ARC,
			{
				path: "src/Bar.tsx",
				text: 'export const Bar = () => (\n\t<span className="before:animate-[arc_480ms_step-end_infinite]" />\n);\n',
			},
		],
		good: [
			ARC,
			{
				path: "src/Bar.tsx",
				text: 'export const Bar = () => (\n\t<span className="before:animate-[arc_480ms_step-end_both]" />\n);\n',
			},
		],
		bypassed: (marker) => [
			ARC,
			{
				path: "src/Bar.tsx",
				text: `export const Bar = () => (\n\t// ${marker}\n\t<span className="before:animate-[arc_480ms_step-end_infinite]" />\n);\n`,
			},
		],
	},
	{
		rule: "looping-paint",
		bad: [
			ARC,
			{
				path: "src/Bar.tsx",
				text: `export const style = {\n\tanimation: \`arc \${ms}ms linear infinite\`,\n};\n`,
			},
		],
		good: [
			ARC,
			{
				path: "src/Bar.tsx",
				text: `export const style = {\n\tanimation: \`arc \${ms}ms linear both\`,\n};\n`,
			},
		],
		bypassed: (marker) => [
			ARC,
			{
				path: "src/Bar.tsx",
				text: `export const style = {\n\t// ${marker}\n\tanimation: \`arc \${ms}ms linear infinite\`,\n};\n`,
			},
		],
	},
	{
		rule: "looping-paint",
		bad: [
			{
				path: "src/glow.ts",
				text: 'el.animate([{ backgroundColor: "red" }], { duration: 1, iterations: Infinity });\n',
			},
		],
		good: [
			{
				path: "src/glow.ts",
				text: 'el.animate([{ opacity: 0 }], { duration: 1, iterations: Infinity });\nel.animate([{ backgroundColor: "red" }], { duration: 1 });\n',
			},
		],
		bypassed: (marker) => [
			{
				path: "src/glow.ts",
				text: `// ${marker}\nel.animate([{ backgroundColor: "red" }], { duration: 1, iterations: Infinity });\n`,
			},
		],
	},
	{
		rule: "looping-paint",
		bad: [
			{
				path: "src/motion.css",
				text: "@theme {\n\t--animate-arc: arc 1s infinite;\n}\n@keyframes arc {\n\tto {\n\t\twidth: 10px;\n\t}\n}\n",
			},
			{ path: "src/A.tsx", text: 'export const a = "animate-arc";\n' },
		],
		good: [
			{
				path: "src/motion.css",
				text: "@theme {\n\t--animate-arc: arc 1s both;\n}\n@keyframes arc {\n\tto {\n\t\twidth: 10px;\n\t}\n}\n",
			},
			{ path: "src/A.tsx", text: 'export const a = "animate-arc";\n' },
		],
		bypassed: (marker) => [
			{
				path: "src/motion.css",
				text: `@theme {\n\t/* ${marker} */\n\t--animate-arc: arc 1s infinite;\n}\n@keyframes arc {\n\tto {\n\t\twidth: 10px;\n\t}\n}\n`,
			},
			{ path: "src/A.tsx", text: 'export const a = "animate-arc";\n' },
		],
	},
	{
		rule: "scroll-driven-paint",
		bad: [
			ARC,
			{
				path: "src/widget.css",
				text: ".list {\n\tanimation-name: arc;\n\tanimation-timeline: scroll(self y);\n}\n",
			},
		],
		good: [
			SPIN,
			{
				path: "src/widget.css",
				text: ".list {\n\tanimation-name: spin-it;\n\tanimation-timeline: scroll(self y);\n}\n",
			},
		],
		bypassed: (marker) => [
			ARC,
			{
				path: "src/widget.css",
				text: `.list {\n\t/* ${marker} */\n\tanimation-name: arc;\n\tanimation-timeline: scroll(self y);\n}\n`,
			},
		],
	},
	{
		rule: "unused-keyframes",
		bad: [ARC],
		good: [ARC, cssUse("arc 1s both")],
		bypassed: (marker) => [
			{ path: ARC.path, text: `/* ${marker} */\n${ARC.text}` },
		],
	},
	{
		rule: "dead-stylesheet",
		bad: [{ path: "src/orphan.css", text: SPIN.text }, cssUse("spin-it 1s")],
		good: [SPIN, cssUse("spin-it 1s")],
		bypassed: (marker) => [
			{ path: "src/orphan.css", text: `/* ${marker} */\n${SPIN.text}` },
			cssUse("spin-it 1s"),
		],
	},
	{
		rule: "animated-list",
		bad: [
			{
				path: "src/Dots.tsx",
				text: 'const CELLS = [1, 2, 3];\nexport const Dots = () =>\n\tCELLS.map((cell) => (\n\t\t<span key={cell} className="animate-pulse" />\n\t));\n',
			},
		],
		good: [
			{
				path: "src/Dots.tsx",
				text: 'const CELLS = [1, 2, 3];\nexport const Dots = ({ rows }) => (\n\t<>\n\t\t<span className="animate-pulse" />\n\t\t{CELLS.map((cell) => (\n\t\t\t<span key={cell} className={cell === 2 ? "animate-spin" : ""} />\n\t\t))}\n\t\t{rows.map((row) => (\n\t\t\t<span key={row} className="animate-spin" />\n\t\t))}\n\t</>\n);\n',
			},
		],
		bypassed: (marker) => [
			{
				path: "src/Dots.tsx",
				text: `const CELLS = [1, 2, 3];\nexport const Dots = () =>\n\tCELLS.map((cell) => (\n\t\t<span\n\t\t\tkey={cell}\n\t\t\t// ${marker}\n\t\t\tclassName="animate-pulse"\n\t\t/>\n\t));\n`,
			},
		],
	},
	{
		rule: "looping-svg",
		bad: [
			{
				path: "src/Busy.tsx",
				text: 'import { Loader } from "lucide-react";\nexport const Busy = () => <Loader className="size-4 animate-spin" />;\n',
			},
		],
		good: [
			{
				path: "src/Busy.tsx",
				text: 'import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";\nimport { Loader } from "lucide-react";\nexport const Busy = () => (\n\t<SpinningIcon icon={Loader} className="size-4 animate-spin" />\n);\n',
			},
		],
		bypassed: (marker) => [
			{
				path: "src/Busy.tsx",
				text: `import { Loader } from "lucide-react";\nexport const Busy = () => (\n\t// ${marker}\n\t<Loader className="size-4 animate-spin" />\n);\n`,
			},
		],
	},
	{
		rule: "masked-animation",
		bad: [SWEEP_CSS, maskedSweep("animate-sweep")],
		good: [
			SWEEP_CSS,
			maskedSweep("animate-sweep-stepped"),
			{
				path: "src/Wave.tsx",
				text: 'export const Wave = () => (\n\t<span className="animate-sweep" style={{ maskImage: STRIP }} />\n);\n',
			},
		],
		bypassed: (marker) => [SWEEP_CSS, maskedSweep("animate-sweep", marker)],
	},
	{
		rule: "fast-state-timer",
		bad: [
			{
				path: "src/useTick.ts",
				text: "const id = setInterval(() => setNow(Date.now()), 250);\n",
			},
		],
		good: [
			{
				path: "src/useTick.ts",
				text: "const TICK_MS = 1000;\nconst a = setInterval(() => setNow(Date.now()), TICK_MS);\nconst b = setInterval(() => ref.current.update(), 16);\n",
			},
		],
		bypassed: (marker) => [
			{
				path: "src/useTick.ts",
				text: `// ${marker}\nconst id = setInterval(() => setNow(Date.now()), 250);\n`,
			},
		],
	},
];

describe("animation guard rules", () => {
	CASES.forEach(({ rule, bad, good, bypassed }, index) => {
		const label = `${rule} #${index}`;

		test(`${label}: fails on a bad sample`, () => {
			expect(rules(bad)).toEqual({ findings: [rule], bypassErrors: 0 });
		});

		test(`${label}: passes on a good sample`, () => {
			expect(rules(good)).toEqual({ findings: [], bypassErrors: 0 });
		});

		test(`${label}: a bypass with a reason passes`, () => {
			expect(rules(bypassed(`${ALLOW} ${rule}: ${REASON}`))).toEqual({
				findings: [],
				bypassErrors: 0,
			});
		});

		test(`${label}: a bypass without a reason fails`, () => {
			const result = rules(bypassed(`${ALLOW} ${rule}`));
			expect(result.findings).toContain(rule);
			expect(result.bypassErrors).toBe(1);
		});
	});
});

describe("animation guard edge cases", () => {
	test("fast-state-timer ignores timer calls in the callback", () => {
		const timers: SourceText = {
			path: "src/useTick.ts",
			text: "const a = setInterval(() => setTimeout(tick, 10), 250);\nconst b = setInterval(() => {\n\tsetInterval(tick, 5000);\n\tsetImmediate(tick);\n}, 250);\n",
		};
		expect(rules([timers])).toEqual({ findings: [], bypassErrors: 0 });
	});

	test("dead-stylesheet is not hidden by a comment or a string", () => {
		const orphan: SourceText = { path: "src/orphan.css", text: SPIN.text };
		const mentions: SourceText = {
			path: "src/Mentions.tsx",
			text: '// import "./orphan.css";\n/* @import "./orphan.css"; */\nexport const name = \'import "./orphan.css"\';\nexport const file = "orphan.css";\n',
		};
		expect(rules([orphan, cssUse("spin-it 1s"), mentions])).toEqual({
			findings: ["dead-stylesheet"],
			bypassErrors: 0,
		});
	});

	test.each([
		['import "./orphan.css";', "src/Root.tsx"],
		['import styles from "../ui/orphan.css?inline";', "src/Root.tsx"],
		['const load = () => import("./orphan.css");', "src/Root.tsx"],
		['@import url("./orphan.css");', "src/app.css"],
		['{ "exports": { "./orphan.css": "./src/orphan.css" } }', "package.json"],
	])("dead-stylesheet accepts %p", (text, path) => {
		const orphan: SourceText = { path: "src/orphan.css", text: SPIN.text };
		expect(rules([orphan, cssUse("spin-it 1s"), { path, text }])).toEqual({
			findings: [],
			bypassErrors: 0,
		});
	});
});

describe("animation guard svg targets", () => {
	test.each([
		'export const A = ({ busy }) => (\n\t<svg className={cn("size-4", busy && "animate-pulse")} />\n);\n',
		'import { VscLoading } from "react-icons/vsc";\nexport const A = () => <VscLoading className="animate-spin" />;\n',
		'export const A = ({ Icon }) => <Icon className="size-3 animate-spin" />;\n',
		'import { StatusIcon } from "./StatusIcon";\nexport const A = () => <StatusIcon className="animate-spin" />;\n',
	])("looping-svg finds %p", (text) => {
		expect(rules([{ path: "src/A.tsx", text }])).toEqual({
			findings: ["looping-svg"],
			bypassErrors: 0,
		});
	});

	test("looping-svg allows a looping wrapper around an svg", () => {
		const wrapped: SourceText = {
			path: "src/A.tsx",
			text: 'import { Loader } from "lucide-react";\nexport const A = () => (\n\t<span className="animate-spin">\n\t\t<Loader className="size-full" />\n\t</span>\n);\n',
		};
		expect(rules([wrapped])).toEqual({ findings: [], bypassErrors: 0 });
	});
});

describe("animation guard keyframe stops", () => {
	test("a costly property in an early stop is found", () => {
		const grow: SourceText = {
			path: "src/motion.css",
			text: "@keyframes grow {\n\t0% {\n\t\twidth: 0;\n\t}\n\t100% {\n\t\topacity: 1;\n\t}\n}\n",
		};
		expect(rules([grow, cssUse("grow 1s infinite")])).toEqual({
			findings: ["looping-paint"],
			bypassErrors: 0,
		});
	});
});

describe("animation guard bypasses", () => {
	test("a bypass that matches nothing fails and says to delete it", () => {
		const result = scan([
			SPIN,
			cssUse("spin-it 2s infinite", `${ALLOW} looping-paint: ${REASON}`),
		]);
		expect(result.findings).toEqual([]);
		expect(formatReport(result)).toContain("Delete this bypass");
	});

	test("a bypass for an unknown rule fails", () => {
		const result = scan([
			SPIN,
			cssUse("spin-it 1s", `${ALLOW} slow-thing: ${REASON}`),
		]);
		expect(formatReport(result)).toContain("names no known rule");
	});

	test("a bypass for a different rule does not hide the finding", () => {
		const result = rules([
			ARC,
			cssUse("arc 2s infinite", `${ALLOW} animated-list: ${REASON}`),
		]);
		expect(result).toEqual({ findings: ["looping-paint"], bypassErrors: 1 });
	});

	test("the report says what, where, why, how to fix and how to bypass", () => {
		const report = formatReport(scan([ARC, cssUse("arc 2s infinite")]));
		expect(report).toContain("[looping-paint] src/widget.css:2");
		expect(report).toContain('"arc" changes stroke-dashoffset');
		expect(report).toContain("Why:");
		expect(report).toContain("Fix:");
		expect(report).toContain("animation-guard-allow looping-paint: <why");
	});
});

describe("masked-animation", () => {
	const masked = (mask: string, inner: string): SourceText => ({
		path: "src/Sweep.tsx",
		text: `export const Sweep = () => (\n\t<span ${mask}>\n\t\t<span ${inner} />\n\t</span>\n);\n`,
	});
	const CLASS_MASK =
		'className="[mask-image:linear-gradient(90deg,#0000,#000)]"';

	test("flags a full-rate loop under a style mask", () => {
		expect(
			rules([
				SWEEP_CSS,
				masked("style={{ maskImage: FADE }}", 'className="animate-sweep"'),
			]).findings,
		).toContain("masked-animation");
	});

	test("reads only class attributes", () => {
		expect(
			rules([SWEEP_CSS, masked(CLASS_MASK, 'data-testid="animate-sweep"')])
				.findings,
		).not.toContain("masked-animation");
	});

	test("checks each animation layer for steps", () => {
		expect(
			rules([
				SWEEP_CSS,
				masked(
					CLASS_MASK,
					'className="animate-[sweep_1s_steps(20)_infinite,sweep_2s_linear_infinite]"',
				),
			]).findings,
		).toContain("masked-animation");
	});
});
