import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import { FAQ_ITEMS } from "@/app/[lang]/components/FAQSection/constants";
import {
	buildCompanyFactsSection,
	buildDeveloperResourcesSection,
	buildFrontmatter,
	buildWhenToUseSection,
	englishText,
	MARKDOWN_TWIN_HEADERS,
	PRODUCT_SUMMARY,
} from "@/lib/llms";

export async function GET() {
	const baseUrl = COMPANY.MARKETING_URL;
	const docsUrl = COMPANY.DOCS_URL;

	const guideLines = [
		"## Guides",
		"",
		`- [Parallel Coding Agents: The Complete Guide](${baseUrl}/parallel-coding-agents)`,
		`- [AI Agent Orchestration for Software Development](${baseUrl}/agent-orchestration)`,
		"",
	];

	const lines: string[] = [
		...buildFrontmatter({
			title: `${BRAND.INTRO_NAME}: Run 100+ parallel coding agents on your machine`,
			description: PRODUCT_SUMMARY,
			canonical: `${baseUrl}/`,
		}),
		`# ${BRAND.INTRO_NAME}: Run 100+ parallel coding agents on your machine`,
		"",
		PRODUCT_SUMMARY,
		"",
		...buildCompanyFactsSection(),
		"",
		"## Features",
		"",
		"- **Parallel agents**: run many coding agents side by side, each in its own Git worktree and branch.",
		"- **Any CLI agent**: Claude Code, OpenAI Codex, OpenCode, and anything else that runs in a terminal.",
		"- **Diff review**: review every change from one dashboard before merging.",
		"- **Chat or terminal**: run an agent as a chat with tool calls and file edits in a transcript, or in a terminal.",
		"- **Persistent terminals**: sessions survive app restarts.",
		"- **Automations** (Pro): run an agent with a prompt on a schedule or when an event happens.",
		`- **MCP server**: drive ${BRAND.NAME} from other AI agents over the Model Context Protocol.`,
		"",
		"## Get started",
		"",
		`- [Download for macOS](${baseUrl}/download)`,
		`- [Documentation](${docsUrl})`,
		`- [GitHub](${COMPANY.GITHUB_URL})`,
		`- [Pricing](${baseUrl}/pricing)`,
		`- [Blog](${baseUrl}/blog)`,
		`- [Changelog](${baseUrl}/changelog)`,
		"",
		...guideLines,
		...buildWhenToUseSection(),
		"",
		...buildDeveloperResourcesSection(),
		"",
		"## FAQ",
		"",
		...FAQ_ITEMS.flatMap((item) => [
			`### ${englishText(item.question)}`,
			"",
			englishText(item.answer),
			"",
		]),
		`## Contact`,
		"",
		`- Support: ${COMPANY.SUPPORT_EMAIL}`,
		`- Team: ${COMPANY.TEAM_EMAIL}`,
		`- [Discord](${COMPANY.DISCORD_URL})`,
		`- [X](${COMPANY.X_URL})`,
		`- [Status](${COMPANY.STATUS_URL})`,
	];

	return new Response(lines.join("\n"), {
		headers: {
			...MARKDOWN_TWIN_HEADERS,
			"Cache-Control": "public, max-age=0, must-revalidate",
		},
	});
}
