import { BRAND } from "@superset/shared/brand";
import { DOCS_BASE_URL } from "@/lib/docs-mcp-server";
import { source } from "@/lib/source";

export const revalidate = false;

export function GET() {
	const lines = [
		`# ${BRAND.INTRO_NAME} Documentation`,
		"",
		`> Official documentation for ${BRAND.INTRO_NAME}: run parallel AI coding agents in a chat or a terminal, in Git worktrees on your machine or in cloud workspaces.`,
		"",
		"Fetch the relevant Markdown pages linked below. Each page includes its source URL and description, followed by the full documentation content.",
		"",
		`Any documentation page is available as Markdown at its URL with .md added, for example ${DOCS_BASE_URL}/cli/getting-started.md, or at its own URL with the header Accept: text/markdown.`,
		"",
		`The full documentation corpus is available at ${DOCS_BASE_URL}/llms-full.txt.`,
		"",
		"## Pages",
		"",
		...source.getPages().map((page) => {
			const description =
				typeof page.data.description === "string" && page.data.description
					? `: ${page.data.description}`
					: "";
			return `- [${page.data.title}](${DOCS_BASE_URL}${page.url === "/" ? "/index" : page.url}.md)${description}`;
		}),
	];

	return new Response(lines.join("\n"), {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"Cache-Control": "public, max-age=3600, s-maxage=3600",
		},
	});
}
