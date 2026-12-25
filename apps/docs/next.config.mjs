import { join } from "node:path";
import { withSentryConfig } from "@sentry/nextjs";
import { readRootDomain } from "@superset/shared/app-identity";
import { withLegacyHostRedirects } from "@superset/shared/legacy-host-redirects";
import { config as dotenvConfig } from "dotenv";
import { createMDX } from "fumadocs-mdx/next";
import { ACCEPTS_MARKDOWN_PATTERN } from "./src/lib/markdown-accept/markdown-accept.mjs";

// Load .env from monorepo root during development
if (process.env.NODE_ENV !== "production") {
	dotenvConfig({
		path: join(process.cwd(), "../../.env"),
		override: true,
		quiet: true,
	});
}

const withMDX = createMDX();

// A documentation page URL: no file extension, and not a route with its own
// response format.
const DOCS_PAGE_PATH =
	"(?!api/|mcp$|og/|ingest|monitoring|_next/|llms\\.mdx|\\.well-known/)[^.]+";

const isProduction = process.env.NODE_ENV === "production";

const contentSecurityPolicy = [
	"default-src 'self'",
	"base-uri 'self'",
	[
		"connect-src 'self'",
		"https://*.ingest.sentry.io",
		"https://*.sentry.io",
		"https://us.posthog.com",
		"https://cloudflareinsights.com",
		!isProduction && "ws:",
		!isProduction && "wss:",
	]
		.filter(Boolean)
		.join(" "),
	"font-src 'self' data:",
	"form-action 'self'",
	"frame-ancestors 'self'",
	"frame-src https://www.youtube.com",
	"img-src 'self' data: blob: https:",
	"media-src 'self'",
	"object-src 'none'",
	[
		"script-src 'self' 'unsafe-inline'",
		"https://static.cloudflareinsights.com",
		!isProduction && "'unsafe-eval'",
	]
		.filter(Boolean)
		.join(" "),
	"style-src 'self' 'unsafe-inline'",
	"worker-src 'self' blob:",
].join("; ");

const securityHeaders = [
	{ key: "Content-Security-Policy", value: contentSecurityPolicy },
	{ key: "X-Content-Type-Options", value: "nosniff" },
	{ key: "X-Frame-Options", value: "SAMEORIGIN" },
	{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
	{
		key: "Permissions-Policy",
		value: "camera=(), microphone=(), geolocation=()",
	},
	...(isProduction
		? [
				{
					key: "Strict-Transport-Security",
					value: "max-age=31536000; includeSubDomains",
				},
			]
		: []),
];

/** @type {import('next').NextConfig} */
const config = {
	reactStrictMode: true,
	// Compiles @lingui/react/macro at build time. Version must stay in
	// lockstep with Next's swc_core ABI.
	experimental: {
		swcPlugins: [["@lingui/swc-plugin", {}]],
	},
	async redirects() {
		const redirects = [
			{
				source: "/docs",
				destination: "/",
				permanent: false,
			},
			// Legacy /docs-prefixed URLs (e.g. /docs/automations) now live at root.
			{
				source: "/docs/:path*",
				destination: "/:path*",
				permanent: true,
			},
			// Old top-level entry points from the previous docs structure (were 404ing).
			{
				source: "/guides/workspace-management",
				destination: "/workspaces",
				permanent: true,
			},
			{
				source: "/getting-started",
				destination: "/overview",
				permanent: true,
			},
			{
				source: "/installation",
				destination: "/overview",
				permanent: true,
			},
			{
				source: "/quick-start",
				destination: "/first-workspace",
				permanent: true,
			},
			{
				source: "/terminal-presets",
				destination: "/terminal-scripts",
				permanent: true,
			},
			{
				source: "/cli",
				destination: "/cli/getting-started",
				permanent: true,
			},
			{
				source: "/plugins",
				destination: "/plugins/overview",
				permanent: true,
			},
			{
				source: "/plugins/wispr-flow",
				destination: "/plugins/available/wispr",
				permanent: true,
			},
			// Remote Workspaces was renamed to Remote Access.
			{
				source: "/remote-workspaces",
				destination: "/remote-access",
				permanent: true,
			},
			{
				source: "/agents",
				destination: "/supported-agents",
				permanent: true,
			},
			// Slash commands in the MCP setup steps that crawlers took as URLs.
			{
				source: "/:path(mcps|mcp-config)",
				destination: "/mcp-server",
				permanent: true,
			},
			{
				source: "/chat-interface",
				destination: "/chat",
				permanent: true,
			},
			{
				source: "/port-management",
				destination: "/ports",
				permanent: true,
			},
			{
				source: "/agent-status-notifications",
				destination: "/agent-status",
				permanent: true,
			},
			{
				source: "/claude-code",
				destination: "/agents/claude-code",
				permanent: true,
			},
			{
				source: "/changelog",
				destination: "https://paradev.com/changelog",
				permanent: true,
			},
			{
				source: "/agent-orchestration",
				destination: "https://paradev.com/agent-orchestration",
				permanent: true,
			},
		];
		return withLegacyHostRedirects(redirects, {
			rootDomain: readRootDomain(),
			site: "docs",
		});
	},
	async headers() {
		// Keep raw markdown surfaces out of the index (they duplicate rendered pages).
		return [
			{
				source: "/(.*)",
				headers: securityHeaders,
			},
			{
				source: "/:path*.mdx",
				headers: [{ key: "X-Robots-Tag", value: "noindex" }],
			},
			{
				source: "/:path*.md",
				headers: [{ key: "X-Robots-Tag", value: "noindex" }],
			},
			{
				source: "/",
				headers: [
					{ key: "Vary", value: "Accept" },
					{
						key: "Link",
						value: '</index.md>; rel="alternate"; type="text/markdown"',
					},
				],
			},
			{
				source: `/:path(${DOCS_PAGE_PATH})`,
				headers: [
					{ key: "Vary", value: "Accept" },
					{
						key: "Link",
						value: '</:path.md>; rel="alternate"; type="text/markdown"',
					},
				],
			},
			{
				source: "/llms-full.txt",
				headers: [{ key: "X-Robots-Tag", value: "noindex" }],
			},
		];
	},
	async rewrites() {
		const acceptsMarkdown = [
			{ type: "header", key: "accept", value: ACCEPTS_MARKDOWN_PATTERN },
		];
		return {
			beforeFiles: [
				{
					source: "/",
					has: acceptsMarkdown,
					destination: "/llms.mdx/index",
				},
				{
					source: `/:path(${DOCS_PAGE_PATH})`,
					has: acceptsMarkdown,
					destination: "/llms.mdx/:path",
				},
			],
			afterFiles: [
				// Fumadocs MDX rewrites
				{
					source: "/:path*.mdx",
					destination: "/llms.mdx/:path*",
				},
				{
					source: "/:path*.md",
					destination: "/llms.mdx/:path*",
				},
				// PostHog rewrites
				{
					source: "/ingest/static/:path*",
					destination: "https://us-assets.i.posthog.com/static/:path*",
				},
				{
					source: "/ingest/:path*",
					destination: "https://us.i.posthog.com/:path*",
				},
				{
					source: "/ingest/decide",
					destination: "https://us.i.posthog.com/decide",
				},
			],
		};
	},
	skipTrailingSlashRedirect: true,
};

export default withSentryConfig(withMDX(config), {
	org: "superset-sh",
	project: "docs",
	applicationKey: "superset-docs",
	silent: !process.env.CI,
	widenClientFileUpload: true,
	tunnelRoute: "/monitoring",
});
