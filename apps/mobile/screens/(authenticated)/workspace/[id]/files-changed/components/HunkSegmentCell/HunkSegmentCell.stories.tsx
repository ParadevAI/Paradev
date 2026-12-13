import type { Meta, StoryObj } from "@storybook/react-native";
import { useWindowDimensions } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { action } from "storybook/actions";
import type { HunkSegment, LineRow } from "../../utils/buildListItems";
import { computeFileDiff } from "../../utils/computeFileDiff";
import {
	contentWidthForChars,
	DIFF_LINE_HEIGHT,
	ESTIMATED_CHAR_WIDTH,
	GUTTER_WIDTH,
} from "../../utils/diffMetrics";
import { HunkSegmentCell } from "./HunkSegmentCell";

const PATH = "packages/shared/src/names/getInitials.ts";

const OLD_SOURCE = [
	"export function getInitials(name: string): string {",
	"	return name",
	'		.split(" ")',
	"		.map((part) => part[0])",
	'		.join("")',
	"		.toUpperCase();",
	"}",
].join("\n");

const NEW_SOURCE = [
	"export function getInitials(name: string | null | undefined): string {",
	'	if (!name) return "";',
	"	return name",
	"		.trim()",
	"		.split(/\\s+/)",
	"		.map((part) => part[0])",
	"		.slice(0, 2)",
	'		.join("")',
	"		.toUpperCase();",
	"}",
].join("\n");

const LONG_LINE_SOURCE = [
	"export const PAGE_COMMENT_ERROR = {",
	'	tooLong: "A comment can be at most 10,000 characters long. Shorten it, or split it into a reply on the same thread so the context stays together.",',
	"};",
].join("\n");

function linesOf(path: string, before: string, after: string): LineRow[] {
	return computeFileDiff(path, before, after).rows.filter(
		(row): row is LineRow => row.kind === "line",
	);
}

function segmentOf(lines: LineRow[]): HunkSegment {
	return {
		key: `${PATH}:segment`,
		path: PATH,
		lines,
		height: lines.length * DIFF_LINE_HEIGHT,
		hasTokens: lines.some((line) => line.tokens),
	};
}

const KEYWORD = "#c678dd";
const FUNCTION = "#61afef";
const TYPE = "#e5c07b";
const STRING = "#98c379";

const TOKENIZED: LineRow[] = [
	{
		kind: "line",
		key: "t1",
		type: "context",
		oldLineNumber: 1,
		newLineNumber: 1,
		text: "export function getInitials(name: string): string {",
		tokens: [
			{ content: "export function ", color: KEYWORD },
			{ content: "getInitials", color: FUNCTION },
			{ content: "(name: " },
			{ content: "string", color: TYPE },
			{ content: "): " },
			{ content: "string", color: TYPE },
			{ content: " {" },
		],
	},
	{
		kind: "line",
		key: "t2",
		type: "del",
		oldLineNumber: 2,
		newLineNumber: null,
		text: '	return name.split(" ")',
		tokens: [
			{ content: "	return ", color: KEYWORD },
			{ content: "name." },
			{ content: "split", color: FUNCTION },
			{ content: "(" },
			{ content: '" "', color: STRING },
			{ content: ")" },
		],
	},
	{
		kind: "line",
		key: "t3",
		type: "add",
		oldLineNumber: null,
		newLineNumber: 2,
		text: "	return name.trim().split(/\\s+/)",
		tokens: [
			{ content: "	return ", color: KEYWORD },
			{ content: "name." },
			{ content: "trim", color: FUNCTION },
			{ content: "()." },
			{ content: "split", color: FUNCTION },
			{ content: "(" },
			{ content: "/\\s+/", color: STRING },
			{ content: ")" },
		],
	},
	{
		kind: "line",
		key: "t4",
		type: "context",
		oldLineNumber: 3,
		newLineNumber: 3,
		text: "}",
		tokens: [{ content: "}" }],
	},
];

function Cell({ lines, scrolled }: { lines: LineRow[]; scrolled?: number }) {
	const { width } = useWindowDimensions();
	const scrollX = useSharedValue(scrolled ?? 0);
	const maxChars = Math.max(...lines.map((line) => line.text.length + 2));
	return (
		<HunkSegmentCell
			codeViewportWidth={width - GUTTER_WIDTH}
			contentWidth={contentWidthForChars(maxChars, ESTIMATED_CHAR_WIDTH)}
			onPressLine={action("press line")}
			scrollX={scrollX}
			segment={segmentOf(lines)}
		/>
	);
}

const meta = {
	title: "workspace/HunkSegmentCell",
	parameters: { fullBleed: true },
	args: { lines: linesOf(PATH, OLD_SOURCE, NEW_SOURCE) },
	render: ({ lines, scrolled }) => <Cell lines={lines} scrolled={scrolled} />,
} satisfies Meta<{ lines: LineRow[]; scrolled?: number }>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Removed and added lines between unchanged context, no syntax colours. */
export const Mixed: Story = {};

export const NewFile: Story = {
	args: { lines: linesOf(PATH, "", NEW_SOURCE) },
};

export const DeletedFile: Story = {
	args: { lines: linesOf(PATH, OLD_SOURCE, "") },
};

export const SyntaxHighlighted: Story = { args: { lines: TOKENIZED } };

/** A line wider than the screen is clipped at the right edge. */
export const LongLine: Story = {
	args: { lines: linesOf(PATH, "", LONG_LINE_SOURCE) },
};

/** The code pans sideways while the line numbers stay put. */
export const ScrolledSideways: Story = {
	args: { lines: linesOf(PATH, "", LONG_LINE_SOURCE), scrolled: 240 },
};
