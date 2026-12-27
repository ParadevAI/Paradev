import {
	CANONICAL_URLS,
	COMPANY,
	DOWNLOAD_URL_MAC_ARM64,
	SOCIAL,
} from "@superset/shared/constants";
import {
	type MdxComponentRenderer,
	mdxToMarkdown,
} from "@superset/shared/mdx-to-markdown";

const SCOPE: Record<string, unknown> = { COMPANY, SOCIAL };
const CALLOUT_LABELS: Record<string, string> = {
	info: "Note",
	warn: "Warning",
	warning: "Warning",
	error: "Error",
	success: "Tip",
};

function lookup(path: string): string | undefined {
	if (!/^[A-Za-z_]\w*(\.[A-Za-z_]\w*)+$/.test(path)) return undefined;
	let value: unknown = SCOPE;
	for (const key of path.split(".")) {
		if (typeof value !== "object" || value === null) return undefined;
		value = (value as Record<string, unknown>)[key];
	}
	return typeof value === "string" ? value : undefined;
}

export function resolveExpression(source: string): string | undefined {
	const template = /^`([^`]*)`$/.exec(source)?.[1];
	if (template === undefined) return lookup(source);
	let resolved = true;
	const text = template.replace(/\$\{([^}]+)\}/g, (_match, path) => {
		const value = lookup(path.trim());
		if (value === undefined) resolved = false;
		return value ?? "";
	});
	return resolved ? text : undefined;
}

function absolute(href: string | undefined): string | undefined {
	const value = href && (resolveExpression(href) ?? href);
	if (!value) return undefined;
	if (value.startsWith("/")) return `${CANONICAL_URLS.DOCS}${value}`;
	return /^(https?:|mailto:|#)/.test(value) ? value : undefined;
}

function quote(children: string): string {
	return children
		.split("\n")
		.map((line) => (line ? `> ${line}` : ">"))
		.join("\n");
}

function records(source: string | undefined): Record<string, string>[] {
	return [...(source ?? "").matchAll(/\{([^{}]*)\}/g)].map((item) =>
		Object.fromEntries(
			[
				...(item[1] ?? "").matchAll(
					/(\w+):\s*(?:"((?:[^"\\]|\\.)*)"|(true|false))/g,
				),
			].map((field) => [
				field[1],
				field[2]?.replace(/\\(.)/g, "$1") ?? field[3] ?? "",
			]),
		),
	);
}

function strings(source: string | undefined): string[] {
	return [...(source ?? "").matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(
		(match) => match[1] ?? "",
	);
}

function table(head: [string, string], rows: [string, string][]): string[] {
	const cell = (value: string) => value.replace(/\|/g, "\\|");
	return [
		`| ${head.join(" | ")} |`,
		"| --- | --- |",
		...rows.map(
			([name, description]) => `| ${cell(name)} | ${cell(description)} |`,
		),
	];
}

const HEADING_ANCHOR = / \[#[^\]\s]+\]$/;

const COMPONENTS: Record<string, MdxComponentRenderer> = {
	Callout: ({ attributes: { title, type = "info" }, children }) =>
		quote(
			title
				? `**${title}**\n\n${children}`
				: `**${CALLOUT_LABELS[type] ?? "Note"}:** ${children}`,
		),
	Card: ({ attributes: { title = "", href }, children }) => {
		const link = absolute(href);
		const label = link ? `[${title}](${link})` : `**${title}**`;
		const text = children.replace(/\s+/g, " ").trim();
		return `- ${label}${text ? `: ${text}` : ""}`;
	},
	Tab: ({ attributes: { value }, children }) =>
		value ? `**${value}**\n\n${children}` : children,
	YouTubeVideo: ({ attributes: { id, title } }) =>
		id
			? `[Video${title ? `: ${title}` : ""}](https://www.youtube.com/watch?v=${id})`
			: "",
	DownloadButton: () =>
		`[Download ${COMPANY.NAME} for macOS](${DOWNLOAD_URL_MAC_ARM64})`,
	Command: ({ attributes, children }) => {
		const args = records(attributes.args).map((arg): [string, string] => {
			const name = arg.variadic === "true" ? `${arg.name}...` : arg.name;
			return [
				arg.required === "true" ? `\`<${name}>\` (required)` : `\`[${name}]\``,
				arg.description ?? "",
			];
		});
		const options = records(attributes.options).map(
			(option): [string, string] => [
				`\`${option.flag}\`${option.required === "true" ? " (required)" : ""}`,
				option.description ?? "",
			],
		);
		const columns = strings(attributes.humanColumns);
		return [
			`#### \`${attributes.name}\``,
			...(attributes.alias ? ["", `Alias: \`${attributes.alias}\``] : []),
			...(children ? ["", children] : []),
			...(args.length
				? ["", "**Arguments**", "", ...table(["Name", "Description"], args)]
				: []),
			...(options.length
				? ["", "**Options**", "", ...table(["Flag", "Description"], options)]
				: []),
			...(columns.length
				? [
						"",
						`Human mode: table with ${columns.map((column) => `\`${column}\``).join(", ")}.`,
					]
				: []),
			...(attributes.quiet ? ["", `\`--quiet\`: ${attributes.quiet}.`] : []),
		].join("\n");
	},
	CommandReturns: ({ children }) => `**Returns**\n\n${children}`,
	JsonOutput: ({ children }) => `With \`--json\`:\n\n${children}`,
};

export function pageMarkdown(processed: string): string {
	return mdxToMarkdown(processed, {
		baseUrl: CANONICAL_URLS.DOCS,
		components: COMPONENTS,
		resolveExpression,
		transformProse: (prose, lineStart) => {
			const [first = "", ...rest] = prose.split("\n");
			return [
				/^#{1,6} ./.test(`${lineStart}${first}`)
					? first.replace(HEADING_ANCHOR, "")
					: first,
				...rest.map((line) =>
					/^#{1,6} ./.test(line) ? line.replace(HEADING_ANCHOR, "") : line,
				),
			].join("\n");
		},
	});
}
