export * from "./manifests.generated";

import { CANONICAL_URLS } from "../app-identity";
import type { OrganizationRole } from "../auth/roles/roles";
import { withOwnDomainTwins } from "../own-domains";
import { BUNDLED_SKILLS } from "./bundled-skills.generated";
import { firstPartyManifest } from "./manifests.generated";

export const DEFAULT_MARKETPLACE = "superset";
export const DEFAULT_MARKETPLACE_REPO = "paradevai/paradev";
export const DEFAULT_MARKETPLACE_REF = "main";

const ORGANIZATION_MARKETPLACE_PREFIX = "organization-";

/** Every organization has its own marketplace name, so two organizations' same-named plugins never share an install key. */
export function organizationMarketplace(organizationId: string): string {
	return `${ORGANIZATION_MARKETPLACE_PREFIX}${organizationId}`;
}

export function organizationIdOfMarketplace(
	marketplace: string,
): string | null {
	return isOrganizationMarketplace(marketplace)
		? marketplace.slice(ORGANIZATION_MARKETPLACE_PREFIX.length) || null
		: null;
}

/** Whether a plugin manifest names a connector or its own MCP server. */
export function manifestHasTools(manifest: unknown): boolean {
	const superset = (
		manifest as {
			extensions?: {
				superset?: { connector?: { slug?: unknown }; mcp?: { url?: unknown } };
			};
		}
	)?.extensions?.superset;
	return (
		typeof superset?.connector?.slug === "string" ||
		typeof superset?.mcp?.url === "string"
	);
}

export function isOrganizationMarketplace(marketplace: string): boolean {
	return marketplace.startsWith(ORGANIZATION_MARKETPLACE_PREFIX);
}

export const ORGANIZATION_PLUGIN_ACCESS = [
	"unavailable",
	"available",
	"installed",
] as const;

export type OrganizationPluginAccess =
	(typeof ORGANIZATION_PLUGIN_ACCESS)[number];

export type OrganizationPluginPolicy = Partial<
	Record<OrganizationRole, OrganizationPluginAccess>
>;

/** A plugin a repository sync adds stays with the admins until one of them opens it to members. */
export const DEFAULT_ORGANIZATION_PLUGIN_POLICY: OrganizationPluginPolicy = {
	owner: "available",
	admin: "available",
};

export function organizationPluginAccess(
	policy: OrganizationPluginPolicy,
	role: string,
): OrganizationPluginAccess {
	return policy[role as OrganizationRole] ?? "unavailable";
}

export const SUPERSET_HOSTED_PLUGINS = [
	"gmail",
	"google-calendar",
	"slack",
	"ynab",
] as const;
export type SupersetHostedPlugin = (typeof SUPERSET_HOSTED_PLUGINS)[number];

export function isSupersetHosted(name: string): boolean {
	return (SUPERSET_HOSTED_PLUGINS as readonly string[]).includes(name);
}
/**
 * The curated plugin catalog the desktop Plugins page renders and installs
 * from. Static for the MVP — each entry is shaped as a pre-resolved plugin
 * manifest using the Codex plugin vocabulary
 * (developers.openai.com/plugins/build/plugins: `name`, `version`,
 * `description`, `interface`, and an `.mcp.json`-shaped `mcpServers` map), so
 * when the catalog grows real sources (git/npm/tarball) entries port
 * field-for-field instead of needing a data migration.
 *
 * Icons stay per-app (`packages/shared` isn't React-aware) — same split as
 * `INTEGRATIONS` in ../integrations.ts.
 */

/**
 * One MCP server a plugin materializes into agent configs. Same shape as a
 * Codex/Claude `.mcp.json` value: remote servers carry `url` (+ transport
 * `type`), local ones `command`/`args`/`env`. Server auth happens in the
 * agent CLI on first use (Codex calls this ON_FIRST_USE) — org
 * integration_connections tokens are a separate plane and never ship here.
 */
export type PluginMcpServerConfig =
	| {
			type: "http" | "sse";
			url: string;
			headers?: Record<string, string>;
			/**
			 * A command printing a JSON object of headers on stdout, run per
			 * connection without persisting credentials. Claude and pdev call it
			 * `headersHelper`; Codex calls it `http_headers_helper`.
			 */
			headersHelper?: string;
	  }
	| {
			command: string;
			args?: readonly string[];
			env?: Record<string, string>;
	  };

export const PLUGIN_CATEGORIES = [
	"Productivity",
	"Communication",
	"Developer tools",
	"Design",
	"Data & APIs",
] as const;

export type PluginCategory = (typeof PLUGIN_CATEGORIES)[number];

export interface PluginCatalogEntry {
	/**
	 * Stable kebab-case id — the key installs, the materialization ledger, and
	 * analytics all hang off. Where a `integration_provider` slug exists for
	 * the same product (linear, github, notion, sentry) the id matches it, so
	 * a future join against `integration_connections` is free.
	 */
	name: string;
	/** Semver; bumping forces re-materialization (Codex convention). */
	version: string;
	description: string;
	interface: {
		displayName: string;
		category: PluginCategory;
		/** A built-in icon key, or an image path inside the plugin (`./assets/icon.png`). */
		icon?: string;
	};
	/**
	 * Server-name → config. Names land verbatim as config keys in agent CLIs
	 * (`mcp__<name>__<tool>` namespacing comes from the CLI itself); ownership
	 * is tracked by the materialization ledger, not the name.
	 */
	mcpServers: Record<string, PluginMcpServerConfig>;
	/** Names of skills the plugin bundles (Codex manifests point `skills` at a directory; a resolved entry lists them). */
	skills?: readonly string[];
	auth?: readonly {
		type: "oauth2" | "api_key";
		label?: string | null;
		inputs?: readonly {
			name: string;
			label?: string;
			placeholder?: string;
			required?: boolean;
			secret?: boolean;
		}[];
	}[];
	/** Curation attribute, not manifest vocabulary: surfaces in Featured. */
	featured?: boolean;
}

/**
 * An MCP server found in the user's agent configs that Superset didn't write
 * — any scope (Claude user/project, Codex, Cursor). Carries enough of the
 * config to match against catalog entries by more than name: people name
 * servers freely ("linear-server"), so identity comes from where the server
 * points, not what it's called.
 */
export interface ExternalMcpServer {
	name: string;
	url?: string;
	command?: string;
	args?: readonly string[];
	/** Where it was found, for display: "Claude Code (project)", "Codex", … */
	source?: string;
}

function urlHost(value: string): string | null {
	try {
		return new URL(value).hostname;
	} catch {
		return null;
	}
}

/**
 * "npx -y @playwright/mcp@latest" → "@playwright/mcp". Only the first
 * non-flag arg names the package — scanning further would match subcommands
 * (e.g. a literal `mcp` arg) and create false matches against unrelated
 * servers.
 */
function packageFromArgs(args: readonly string[] | undefined): string | null {
	for (const arg of args ?? []) {
		if (arg.startsWith("-")) continue;
		const match = arg.match(/^(@?[^@]+(?:\/[^@]+)?)(?:@[^@]*)?$/);
		return match?.[1] ?? null;
	}
	return null;
}

function isPluginProxyUrl(value: string): boolean {
	return value.startsWith(`${SUPERSET_API_URL}/mcp/plugins/`);
}

export function sameMcpEndpoint(a: string, b: string): boolean {
	try {
		const [x, y] = [new URL(a), new URL(b)];
		const path = (url: URL) => url.pathname.replace(/\/+$/, "");
		return (
			x.protocol === y.protocol &&
			x.host === y.host &&
			path(x) === path(y) &&
			x.search === y.search
		);
	} catch {
		return false;
	}
}

function externalMatchesConfig(
	server: ExternalMcpServer,
	catalogName: string,
	config: PluginMcpServerConfig,
): boolean {
	if (server.name === catalogName) return true;
	if ("url" in config && server.url) {
		const catalogHost = urlHost(config.url);
		if (isPluginProxyUrl(config.url) || catalogHost === "localhost") {
			if (sameMcpEndpoint(config.url, server.url)) return true;
		} else {
			const serverHost = urlHost(server.url);
			if (
				catalogHost !== null &&
				serverHost !== null &&
				withOwnDomainTwins([catalogHost]).includes(serverHost)
			)
				return true;
		}
	}
	if ("command" in config) {
		const pkg = packageFromArgs(config.args);
		if (pkg !== null) {
			const haystack = [server.command ?? "", ...(server.args ?? [])].join(" ");
			if (haystack.includes(pkg)) return true;
		}
	}
	return false;
}

/**
 * Whether one catalog server is already covered by an entry the user wrote
 * themselves — matched by name, remote URL hostname (our own root domains
 * count as one host; the full endpoint for a plugin proxy URL, which all
 * share one host), or the npm package a stdio server runs (people name
 * servers freely, e.g. "linear-server").
 * The materializer skips satisfied servers so installing never duplicates.
 */
export function isServerSatisfiedExternally(
	catalogName: string,
	config: PluginMcpServerConfig,
	external: readonly ExternalMcpServer[],
): boolean {
	return external.some((server) =>
		externalMatchesConfig(server, catalogName, config),
	);
}

/** What a plugin puts on your machine, for at-a-glance labeling in the UI. */
export type PluginComponentKind = "mcp" | "cli" | "skills";

/**
 * Derived from the manifest so labels can't drift from behavior: a remote
 * `url` server is "mcp", a `command` server runs a local process ("cli"),
 * bundled skills are "skills".
 */
export function getPluginComponentKinds(
	plugin: PluginCatalogEntry,
): PluginComponentKind[] {
	const kinds = new Set<PluginComponentKind>();
	for (const config of Object.values(plugin.mcpServers)) {
		kinds.add("url" in config ? "mcp" : "cli");
	}
	if (plugin.skills && plugin.skills.length > 0) {
		kinds.add("skills");
	}
	return [...kinds];
}

/**
 * The managed skills the `superset` plugin provisions into every agent CLI
 * (see packages/agent-setup/src/managed-skills.ts). The Plugins page lists
 * these read-only on its Skills tab; they are not installable units in the
 * MVP.
 */
export const SUPERSET_MANAGED_SKILLS = BUNDLED_SKILLS;

export const PLUGIN_CATALOG: readonly PluginCatalogEntry[] = [
	{
		name: "superset",
		version: "1.0.0",
		description: "Manage Paradev workspaces, tasks, and automations",
		interface: { displayName: "Paradev", category: "Productivity" },
		mcpServers: {
			superset: { type: "http", url: CANONICAL_URLS.MCP },
		},
		skills: SUPERSET_MANAGED_SKILLS.map((skill) => skill.name),
		featured: true,
	},
	{
		name: "linear",
		version: "1.5.2",
		description: "Plan and build products",
		interface: { displayName: "Linear", category: "Productivity" },
		auth: [{ type: "oauth2" }],
		mcpServers: {
			linear: { type: "http", url: "https://mcp.linear.app/mcp" },
		},
		featured: true,
	},
	{
		name: "github",
		version: "1.0.1",
		description: "Work with issues, pull requests, and repos",
		interface: { displayName: "GitHub", category: "Developer tools" },
		auth: [{ type: "oauth2" }],
		mcpServers: {
			github: { type: "http", url: "https://api.githubcopilot.com/mcp/" },
		},
		featured: true,
	},
	{
		name: "notion",
		version: "1.0.2",
		description: "Notion workflows for specs, research, and docs",
		interface: { displayName: "Notion", category: "Productivity" },
		mcpServers: {
			notion: { type: "http", url: "https://mcp.notion.com/mcp" },
		},
		featured: true,
	},
	{
		name: "sentry",
		version: "1.0.0",
		description: "Debug with production error context",
		interface: { displayName: "Sentry", category: "Developer tools" },
		auth: [{ type: "oauth2" }],
		mcpServers: {
			sentry: { type: "http", url: "https://mcp.sentry.dev/mcp" },
		},
		featured: true,
	},
	{
		name: "figma",
		version: "1.0.0",
		description: "Bring designs into your workflow",
		interface: { displayName: "Figma", category: "Design" },
		mcpServers: {
			figma: { type: "http", url: "https://mcp.figma.com/mcp" },
		},
	},
	{
		name: "autumn",
		version: "1.0.0",
		description: "Manage customers, plans, and billing in Autumn",
		interface: { displayName: "Autumn", category: "Data & APIs" },
		auth: [{ type: "oauth2" }],
		mcpServers: {
			autumn: { type: "http", url: "https://mcp.useautumn.com/mcp" },
		},
	},
	{
		name: "stripe",
		version: "1.0.0",
		description: "Query payments data and Stripe docs",
		interface: { displayName: "Stripe", category: "Data & APIs" },
		mcpServers: {
			stripe: { type: "http", url: "https://mcp.stripe.com" },
		},
	},
	{
		name: "neon",
		version: "1.0.0",
		description: "Manage Postgres branches and run queries",
		interface: { displayName: "Neon", category: "Data & APIs" },
		mcpServers: {
			neon: { type: "http", url: "https://mcp.neon.tech/mcp" },
		},
	},
	{
		name: "clickhouse",
		version: "1.0.0",
		description: "Query ClickHouse Cloud and review its services",
		interface: { displayName: "ClickHouse", category: "Data & APIs" },
		mcpServers: {
			clickhouse: { type: "http", url: "https://mcp.clickhouse.cloud/mcp" },
		},
	},
	{
		name: "exa",
		version: "1.0.1",
		description: "Search the web, companies, and people",
		interface: { displayName: "Exa", category: "Data & APIs" },
		mcpServers: {
			exa: { type: "http", url: "https://mcp.exa.ai/mcp" },
		},
	},
	{
		name: "context7",
		version: "1.0.0",
		description: "Up-to-date docs for any library",
		interface: { displayName: "Context7", category: "Developer tools" },
		mcpServers: {
			context7: { type: "http", url: "https://mcp.context7.com/mcp" },
		},
	},
	{
		name: "playwright",
		version: "1.0.0",
		description: "Drive and test a real browser",
		interface: { displayName: "Playwright", category: "Developer tools" },
		mcpServers: {
			playwright: { command: "npx", args: ["-y", "@playwright/mcp@latest"] },
		},
		featured: true,
	},
	{
		name: "beeper",
		version: "1.0.1",
		description:
			"Local only. Beeper Desktop must be running on the same machine as your agent. Search chats, catch up on unread messages and draft replies.",
		interface: { displayName: "Beeper", category: "Communication" },
		mcpServers: {
			beeper: { type: "http", url: "http://localhost:23373/v0/mcp" },
		},
		skills: ["triage"],
	},
	{
		name: "slack",
		version: "1.2.3",
		description: "Read and send messages in your workspace",
		interface: { displayName: "Slack", category: "Communication" },
		auth: [{ type: "oauth2" }],
		mcpServers: {},
	},
	{
		name: "gmail",
		version: "1.1.5",
		description: "Read, search, send, and organize mail in your Gmail account",
		interface: { displayName: "Gmail", category: "Communication" },
		auth: [{ type: "oauth2" }],
		mcpServers: {},
	},
	{
		name: "google-calendar",
		version: "1.0.0",
		description: "Read and manage your Google Calendar",
		interface: { displayName: "Google Calendar", category: "Productivity" },
		auth: [{ type: "oauth2" }],
		mcpServers: {},
	},
	{
		name: "vercel",
		version: "1.0.0",
		description: "Manage deployments, projects, and logs",
		interface: { displayName: "Vercel", category: "Developer tools" },
		mcpServers: {
			vercel: { type: "http", url: "https://mcp.vercel.com" },
		},
	},
	{
		name: "resend",
		version: "1.0.0",
		description: "Send and debug email",
		interface: { displayName: "Resend", category: "Developer tools" },
		auth: [{ type: "oauth2" }],
		mcpServers: {
			resend: { type: "http", url: "https://mcp.resend.com/mcp" },
		},
	},
	{
		name: "supabase",
		version: "1.0.0",
		description: "Manage your Supabase projects and data",
		interface: { displayName: "Supabase", category: "Data & APIs" },
		mcpServers: {
			supabase: { type: "http", url: "https://mcp.supabase.com/mcp" },
		},
	},
	{
		name: "posthog",
		version: "1.0.0",
		description: "Query analytics, insights, and feature flags",
		interface: { displayName: "PostHog", category: "Data & APIs" },
		mcpServers: {
			posthog: { type: "http", url: "https://mcp.posthog.com/mcp" },
		},
	},
	{
		name: "peec",
		version: "1.0.0",
		description: "Track your brand in AI search",
		interface: { displayName: "Peec AI", category: "Data & APIs" },
		mcpServers: {
			peec: { type: "http", url: "https://api.peec.ai/mcp" },
		},
	},
	{
		name: "sazabi",
		version: "1.0.0",
		description: "Investigate production logs and issues",
		interface: { displayName: "Sazabi", category: "Developer tools" },
		mcpServers: {
			sazabi: { type: "http", url: "https://mcp.sazabi.com/mcp" },
		},
	},
	{
		name: "inngest",
		version: "1.0.0",
		description: "Debug runs and operate functions",
		interface: { displayName: "Inngest", category: "Developer tools" },
		mcpServers: {
			inngest: { type: "http", url: "https://api.inngest.com/mcp" },
		},
	},
	{
		name: "firecrawl",
		version: "1.0.0",
		description: "Search, scrape, and crawl the web",
		interface: { displayName: "Firecrawl", category: "Data & APIs" },
		mcpServers: {
			firecrawl: {
				type: "http",
				url: "https://mcp.firecrawl.dev/v2/mcp-oauth",
			},
		},
	},
	{
		name: "ahrefs",
		version: "1.0.0",
		description: "Research backlinks, keywords, and rankings",
		interface: { displayName: "Ahrefs", category: "Data & APIs" },
		mcpServers: {
			ahrefs: { type: "http", url: "https://api.ahrefs.com/mcp/mcp" },
		},
	},
	{
		name: "planetscale",
		version: "1.0.0",
		description: "Inspect databases and branches and run SQL",
		interface: { displayName: "PlanetScale", category: "Data & APIs" },
		mcpServers: {
			planetscale: {
				type: "http",
				url: "https://mcp.pscale.dev/mcp/planetscale",
			},
		},
	},
	{
		name: "apify",
		version: "1.0.0",
		description: "Run Actors to scrape and extract web data",
		interface: { displayName: "Apify", category: "Data & APIs" },
		mcpServers: {
			apify: { type: "http", url: "https://mcp.apify.com" },
		},
	},
	{
		name: "prisma",
		version: "1.0.0",
		description: "Manage Prisma Postgres databases and run SQL",
		interface: { displayName: "Prisma", category: "Data & APIs" },
		mcpServers: {
			prisma: { type: "http", url: "https://mcp.prisma.io/mcp" },
		},
	},
	{
		name: "axiom",
		version: "1.0.0",
		description: "Query production logs, traces and metrics",
		interface: { displayName: "Axiom", category: "Developer tools" },
		mcpServers: {
			axiom: { type: "http", url: "https://mcp.axiom.co/mcp" },
		},
	},
	{
		name: "grafana",
		version: "1.0.0",
		description: "Query metrics, logs and traces in Grafana Cloud",
		interface: { displayName: "Grafana", category: "Developer tools" },
		mcpServers: {
			grafana: { type: "http", url: "https://mcp.grafana.com/mcp" },
		},
	},
	{
		name: "launchdarkly",
		version: "1.0.0",
		description: "Manage feature flags, experiments and releases",
		interface: { displayName: "LaunchDarkly", category: "Developer tools" },
		mcpServers: {
			launchdarkly: { type: "http", url: "https://mcp.launchdarkly.com/mcp" },
		},
	},
	{
		name: "huggingface",
		version: "1.0.0",
		description: "Find models, datasets and papers, and run Jobs",
		interface: { displayName: "Hugging Face", category: "Developer tools" },
		mcpServers: {
			huggingface: { type: "http", url: "https://huggingface.co/mcp" },
		},
	},
	{
		name: "betterstack",
		version: "1.0.0",
		description: "Investigate incidents, logs, metrics and uptime",
		interface: { displayName: "Better Stack", category: "Developer tools" },
		mcpServers: {
			betterstack: { type: "http", url: "https://mcp.betterstack.com" },
		},
	},
	{
		name: "gitlab",
		version: "1.0.0",
		description: "Work with projects, merge requests, and pipelines",
		interface: { displayName: "GitLab", category: "Developer tools" },
		mcpServers: {
			gitlab: { type: "http", url: "https://gitlab.com/api/v4/mcp" },
		},
	},
	{
		name: "cloudflare",
		version: "1.0.0",
		description: "Manage Workers, DNS, R2, D1 and the rest of Cloudflare",
		interface: { displayName: "Cloudflare", category: "Developer tools" },
		mcpServers: {
			cloudflare: { type: "http", url: "https://mcp.cloudflare.com/mcp" },
		},
	},
	{
		name: "netlify",
		version: "1.0.0",
		description: "Manage projects, deploys, env vars and Agent Runners",
		interface: { displayName: "Netlify", category: "Developer tools" },
		mcpServers: {
			netlify: { type: "http", url: "https://mcp.netlify.com/mcp" },
		},
	},
	{
		name: "clerk",
		version: "1.0.0",
		description: "Manage Clerk apps, auth settings, and users",
		interface: { displayName: "Clerk", category: "Developer tools" },
		mcpServers: {
			clerk: { type: "http", url: "https://mcp.clerk.com/mcp" },
		},
	},
	{
		name: "zapier",
		version: "1.0.0",
		description: "Run actions in thousands of apps",
		interface: { displayName: "Zapier", category: "Productivity" },
		mcpServers: {
			zapier: { type: "http", url: "https://mcp.zapier.com/api/v1/connect" },
		},
	},
	{
		name: "tavily",
		version: "1.0.0",
		description: "Search, extract, crawl and research the web",
		interface: { displayName: "Tavily", category: "Data & APIs" },
		mcpServers: {
			tavily: { type: "http", url: "https://mcp.tavily.com/mcp" },
		},
	},
	{
		name: "serpapi",
		version: "1.0.0",
		description: "Live search results from Google and other engines",
		interface: { displayName: "SerpApi", category: "Data & APIs" },
		mcpServers: {
			serpapi: { type: "http", url: "https://mcp.serpapi.com/mcp" },
		},
	},
	{
		name: "traceroot",
		version: "1.0.0",
		description: "Continuously improve your AI agents",
		interface: { displayName: "traceroot", category: "Developer tools" },
		mcpServers: {
			traceroot: { type: "http", url: "https://mcp.traceroot.ai/mcp" },
		},
	},
	{
		name: "revyl",
		version: "1.0.0",
		description: "Run your app on real iOS, Android, and web cloud devices",
		interface: { displayName: "Revyl", category: "Developer tools" },
		mcpServers: {
			revyl: { type: "http", url: "https://backend.revyl.ai/api/v1/mcp" },
		},
	},
	{
		name: "wispr",
		version: "1.0.0",
		description: "Search your meeting notes and transcripts",
		interface: { displayName: "Wispr Flow", category: "Productivity" },
		mcpServers: {
			wispr: { type: "http", url: "https://api.wisprflow.ai/connect/mcp" },
		},
	},
	{
		name: "superhuman",
		version: "1.0.0",
		description: "Search and manage your email",
		interface: { displayName: "Superhuman", category: "Communication" },
		mcpServers: {
			superhuman: {
				type: "http",
				url: "https://mcp.mail.superhuman.com/mcp",
			},
		},
	},
	{
		name: "granola",
		version: "1.0.0",
		description: "Search and use your meeting notes",
		interface: { displayName: "Granola", category: "Productivity" },
		mcpServers: {
			granola: { type: "http", url: "https://mcp.granola.ai/mcp" },
		},
	},
	{
		name: "circleback",
		version: "1.0.0",
		description: "Meeting notes, action items, and transcripts",
		interface: { displayName: "Circleback", category: "Productivity" },
		mcpServers: {
			circleback: { type: "http", url: "https://circleback.ai/api/mcp" },
		},
	},
	{
		name: "monday",
		version: "1.0.0",
		description: "Manage boards, items, docs, and updates",
		interface: { displayName: "monday.com", category: "Productivity" },
		mcpServers: {
			monday: { type: "http", url: "https://mcp.monday.com/mcp" },
		},
	},
	{
		name: "airtable",
		version: "1.0.0",
		description: "Read and update bases, tables, and records",
		interface: { displayName: "Airtable", category: "Productivity" },
		mcpServers: {
			airtable: { type: "http", url: "https://mcp.airtable.com/mcp" },
		},
	},
	{
		name: "clickup",
		version: "1.0.0",
		description: "Manage tasks, docs, and chat",
		interface: { displayName: "ClickUp", category: "Productivity" },
		mcpServers: {
			clickup: { type: "http", url: "https://mcp.clickup.com/mcp" },
		},
	},
	{
		name: "miro",
		version: "1.0.0",
		description: "Read and build Miro boards",
		interface: { displayName: "Miro", category: "Productivity" },
		mcpServers: {
			miro: { type: "http", url: "https://mcp.miro.com/" },
		},
	},
	{
		name: "webflow",
		version: "1.0.0",
		description: "Build and manage Webflow sites",
		interface: { displayName: "Webflow", category: "Design" },
		mcpServers: {
			webflow: { type: "http", url: "https://mcp.webflow.com/mcp" },
		},
	},
	{
		name: "attio",
		version: "1.0.0",
		description: "Manage CRM records, notes, and tasks",
		interface: { displayName: "Attio", category: "Productivity" },
		mcpServers: {
			attio: { type: "http", url: "https://mcp.attio.com/mcp" },
		},
	},
	{
		name: "apollo",
		version: "1.0.0",
		description: "Prospect, enrich, and manage your pipeline",
		interface: { displayName: "Apollo", category: "Data & APIs" },
		mcpServers: {
			apollo: { type: "http", url: "https://mcp.apollo.io/mcp" },
		},
	},
	{
		name: "postman",
		version: "1.0.0",
		description: "Manage collections, specs, mocks, and monitors",
		interface: { displayName: "Postman", category: "Developer tools" },
		mcpServers: {
			postman: { type: "http", url: "https://mcp.postman.com/mcp" },
		},
	},
	{
		name: "railway",
		version: "1.0.0",
		description: "Manage projects, databases, and deployments",
		interface: { displayName: "Railway", category: "Developer tools" },
		mcpServers: {
			railway: { type: "http", url: "https://mcp.railway.com" },
		},
	},
	{
		name: "amplitude",
		version: "1.0.0",
		description: "Query product analytics and manage experiments",
		interface: { displayName: "Amplitude", category: "Data & APIs" },
		mcpServers: {
			amplitude: { type: "http", url: "https://mcp.amplitude.com/mcp" },
		},
	},
	{
		name: "chrome-devtools",
		version: "1.0.0",
		description: "Inspect and debug pages with Chrome DevTools",
		interface: {
			displayName: "Chrome DevTools",
			category: "Developer tools",
		},
		mcpServers: {
			"chrome-devtools": {
				command: "npx",
				args: ["-y", "chrome-devtools-mcp@latest"],
			},
		},
	},
	{
		name: "ynab",
		version: "1.0.0",
		description:
			"Track money in YNAB: accounts, categories, budgets, and transactions",
		interface: { displayName: "YNAB", category: "Productivity" },
		auth: [{ type: "api_key", label: "Personal Access Token" }],
		mcpServers: {},
	},
];

export const SUPERSET_API_URL = "https://api.superset.sh";

/**
 * Where an agent reaches a plugin whose tools run on someone's credential.
 * Superset fronts every one of them, so the agent holds a Superset token and
 * never the vendor's — and the endpoint is `/mcp/plugins/<marketplace>/<name>`,
 * which the manifest already determines. Writing it out per plugin would only
 * add somewhere for it to be wrong.
 */
export function pluginProxyMcpServers(
	name: string,
	marketplace: string = DEFAULT_MARKETPLACE,
	options: { headersHelper?: string } = {},
): Record<string, PluginMcpServerConfig> | undefined {
	if (!pluginConnectorSlug(name)) return undefined;
	return proxyMcpServer(name, marketplace, options);
}

function proxyMcpServer(
	name: string,
	marketplace: string,
	options: { headersHelper?: string },
	key: string = name,
): Record<string, PluginMcpServerConfig> {
	return {
		[key]: {
			type: "http",
			url: `${SUPERSET_API_URL}/mcp/plugins/${marketplace}/${name}`,
			...(options.headersHelper
				? { headersHelper: options.headersHelper }
				: {}),
		},
	};
}

/**
 * The MCP entries an installed set should materialize, merged.
 *
 * Shared so the desktop and the host-service compute the same desired set from
 * the same catalog: two copies of this is how one surface writes an entry the
 * other reaps. A disabled install contributes nothing, which is what makes a
 * disable reap its servers.
 */
export function desiredPluginMcpServers(
	installed: readonly {
		name: string;
		marketplace?: string;
		enabled?: boolean;
		tools?: boolean;
	}[],
	options: {
		/** Command printing the auth header, so no entry needs its own OAuth. */
		headersHelper?: string;
	} = {},
): Record<string, PluginMcpServerConfig> {
	const desired: Record<string, PluginMcpServerConfig> = {};
	const organizationNames = new Map<string, number>();
	for (const install of installed) {
		if (install.marketplace && isOrganizationMarketplace(install.marketplace)) {
			organizationNames.set(
				install.name,
				(organizationNames.get(install.name) ?? 0) + 1,
			);
		}
	}
	for (const install of installed) {
		if (install.enabled === false) continue;
		// This catalog is the first-party one, and the proxy URL names the
		// marketplace it came from: another marketplace's same-named plugin
		// would otherwise be served Superset's.
		const marketplace = install.marketplace || DEFAULT_MARKETPLACE;
		if (isOrganizationMarketplace(marketplace)) {
			if (install.tools === false) continue;
			const shared = (organizationNames.get(install.name) ?? 0) > 1;
			const key = shared
				? `${install.name}-${organizationIdOfMarketplace(marketplace)?.slice(0, 8)}`
				: install.name;
			Object.assign(
				desired,
				proxyMcpServer(install.name, marketplace, options, key),
			);
			continue;
		}
		if (marketplace !== DEFAULT_MARKETPLACE) continue;
		const entry = PLUGIN_CATALOG.find((p) => p.name === install.name);
		if (!entry) continue;
		const proxied = pluginProxyMcpServers(install.name, marketplace, options);
		Object.assign(desired, proxied ?? entry.mcpServers);
	}
	return desired;
}

export function pluginConnectorSlug(name: string): string | undefined {
	const extension = firstPartyManifest(name)?.extensions?.superset as
		| { connector?: { slug: string } }
		| undefined;
	return extension?.connector?.slug;
}

export function getPluginByName(name: string): PluginCatalogEntry | undefined {
	const entry = PLUGIN_CATALOG.find((plugin) => plugin.name === name);
	if (!entry) return undefined;
	const proxied = pluginProxyMcpServers(name);
	return proxied ? { ...entry, mcpServers: proxied } : entry;
}

/**
 * The desktop's old install record in local-db settings. Nothing writes it
 * now. The desktop reads it at each boot only to copy entries it has not seen
 * into installed_plugins.json; the column stays so a build from before the
 * move can still open the database.
 */
export interface InstalledPlugin {
	name: string;
	version: string;
	installedAt: string;
	/**
	 * false = keep the install record but materialize nothing (Codex's
	 * `enabled = false` semantics). Absent means enabled — records written
	 * before this field existed stay active.
	 */
	enabled?: boolean;
}
