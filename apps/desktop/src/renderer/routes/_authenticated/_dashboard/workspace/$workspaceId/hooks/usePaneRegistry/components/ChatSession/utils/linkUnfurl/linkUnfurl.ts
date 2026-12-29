import { stripLocation } from "renderer/lib/pathText";
import { parseGithubWorkItemUrl } from "../githubWorkItem";
import { parseSupersetAppLink } from "../supersetAppLink";

export type LinkUnfurl = {
	icon:
		| { kind: "plugin"; name: string }
		| { kind: "file"; fileName: string }
		| { kind: "environment" };
	label?: string;
};

type LinkTarget = { href: string; url: URL | null; isLocalPath: boolean };

type LinkUnfurler = (target: LinkTarget, webUrl: string) => LinkUnfurl | null;

const HUGGING_FACE_HOST = /(^|\.)(huggingface\.co|hf\.co|hf\.space)$/;
const HUGGING_FACE_SPACE_HOST = /(^|\.)hf\.space$/;
const HUGGING_FACE_REPO_PAGE =
	/^\/(?!(avatars|front|api)\/)((datasets|spaces|models)\/)?[^/]+\/[^/]+\/?$/;

const SERVICE_HOSTS: [RegExp, string][] = [
	[/(^|\.)beeper\.com$/, "beeper"],
	[/^mail\.google\.com$/, "gmail"],
	[/^calendar\.google\.com$/, "google-calendar"],
	[/^(www\.)?linear\.app$/, "linear"],
	[/^(www\.|gist\.)?github\.com$/, "github"],
	[/(^|\.)slack\.com$/, "slack"],
	[/(^|\.)notion\.(so|site)$/, "notion"],
	[/(^|\.)sentry\.io$/, "sentry"],
	[/(^|\.)posthog\.com$/, "posthog"],
	[/(^|\.)vercel\.com$/, "vercel"],
	[/(^|\.)resend\.com$/, "resend"],
	[/(^|\.)figma\.com$/, "figma"],
	[/(^|\.)stripe\.com$/, "stripe"],
	[/(^|\.)neon\.(tech|com)$/, "neon"],
	[/(^|\.)ynab\.com$/, "ynab"],
	[/(^|\.)granola\.(ai|so)$/, "granola"],
	[/(^|\.)superhuman\.com$/, "superhuman"],
	[/(^|\.)circleback\.ai$/, "circleback"],
	[/(^|\.)peec\.ai$/, "peec"],
	[/(^|\.)sazabi\.com$/, "sazabi"],
	[/(^|\.)supabase\.(com|co)$/, "supabase"],
	[/(^|\.)inngest\.com$/, "inngest"],
	[/(^|\.)firecrawl\.dev$/, "firecrawl"],
	[/(^|\.)wisprflow\.ai$/, "wispr"],
	[/(^|\.)ahrefs\.com$/, "ahrefs"],
	[/(^|\.)planetscale\.com$/, "planetscale"],
	[/(^|\.)clickhouse\.(cloud|com)$/, "clickhouse"],
	[/(^|\.)traceroot\.ai$/, "traceroot"],
	[/(^|\.)axiom\.co$/, "axiom"],
	[/(^|\.)betterstack\.com$/, "betterstack"],
	[/(^|\.)gitlab\.com$/, "gitlab"],
	[/(^|\.)apify\.com$/, "apify"],
	[/(^|\.)cloudflare\.com$/, "cloudflare"],
	[/(^|\.)context7\.com$/, "context7"],
	[/(^|\.)prisma\.io$/, "prisma"],
	[/(^|\.)airtable\.com$/, "airtable"],
	[/(^|\.)zapier\.com$/, "zapier"],
	[/(^|\.)clickup\.com$/, "clickup"],
	[/(^|\.)monday\.com$/, "monday"],
	[/(^|\.)attio\.com$/, "attio"],
	[/(^|\.)tavily\.com$/, "tavily"],
	[/(^|\.)grafana\.(com|net)$/, "grafana"],
	[/(^|\.)launchdarkly\.com$/, "launchdarkly"],
	[HUGGING_FACE_HOST, "huggingface"],
	[/(^|\.)serpapi\.com$/, "serpapi"],
	[/(^|\.)netlify\.com$/, "netlify"],
	[/(^|\.)clerk\.com$/, "clerk"],
	[/(^|\.)miro\.com$/, "miro"],
	[/(^|\.)webflow\.com$/, "webflow"],
	[/(^|\.)apollo\.io$/, "apollo"],
	[/(^|\.)((get)?postman\.com|postman\.co)$/, "postman"],
	[/(^|\.)railway\.com$/, "railway"],
	[/(^|\.)amplitude\.com$/, "amplitude"],
	[/^(?!cdn\.sanity\.io$)(.+\.)?sanity\.(io|studio)$/, "sanity"],
];

const FILE_EXTENSION = /[^.]\.((?=\d*[a-z])[a-z0-9]{1,8})$/i;
const WEB_PAGE_EXTENSIONS = new Set([
	"html",
	"htm",
	"php",
	"asp",
	"aspx",
	"jsp",
]);

function decodePath(path: string): string {
	try {
		return decodeURI(path);
	} catch {
		return path;
	}
}

function lastSegment(path: string): string {
	return path.split("/").filter(Boolean).at(-1) ?? "";
}

const supersetApp: LinkUnfurler = ({ href }, webUrl) => {
	const link = parseSupersetAppLink(href, webUrl);
	if (!link) return null;
	const icon = { kind: "plugin", name: "superset" } as const;
	switch (link.kind) {
		case "page":
			return { icon, label: link.slug };
		case "task":
			return { icon, label: link.taskId };
		case "plugin":
			return { icon: { kind: "plugin", name: link.pluginName } };
		case "environment":
			return { icon: { kind: "environment" } };
		default:
			return { icon };
	}
};

const googleDocs: LinkUnfurler = ({ url }) => {
	if (url?.hostname !== "docs.google.com") return null;
	if (url.pathname.startsWith("/spreadsheets/")) {
		return { icon: { kind: "plugin", name: "google-sheets" } };
	}
	return { icon: { kind: "plugin", name: "google-docs" } };
};

const githubReference: LinkUnfurler = ({ href }) => {
	const item = parseGithubWorkItemUrl(href);
	if (!item) return null;
	return {
		icon: { kind: "plugin", name: "github" },
		label: `${item.owner}/${item.repo}#${item.number}`,
	};
};

const linearIssue: LinkUnfurler = ({ url }) => {
	if (url?.hostname !== "linear.app") return null;
	const identifier = url.pathname.match(
		/^\/[^/]+\/issue\/([A-Z0-9]+-\d+)/,
	)?.[1];
	if (!identifier) return null;
	return { icon: { kind: "plugin", name: "linear" }, label: identifier };
};

const huggingfaceFile: LinkUnfurler = (target, webUrl) => {
	const { url } = target;
	if (!url || !HUGGING_FACE_HOST.test(url.hostname)) return null;
	if (
		!HUGGING_FACE_SPACE_HOST.test(url.hostname) &&
		HUGGING_FACE_REPO_PAGE.test(url.pathname)
	)
		return null;
	const unfurl = file(target, webUrl);
	return unfurl?.label
		? { icon: { kind: "plugin", name: "huggingface" }, label: unfurl.label }
		: null;
};

const service: LinkUnfurler = ({ url }) => {
	if (!url) return null;
	const entry = SERVICE_HOSTS.find(([host]) => host.test(url.hostname));
	return entry ? { icon: { kind: "plugin", name: entry[1] } } : null;
};

const file: LinkUnfurler = ({ href, url, isLocalPath }) => {
	const path = isLocalPath ? stripLocation(href) : url ? url.pathname : null;
	if (!path) return null;
	const fileName = lastSegment(isLocalPath ? path : decodePath(path));
	const extension = fileName.match(FILE_EXTENSION)?.[1]?.toLowerCase();
	if (!extension || (!isLocalPath && WEB_PAGE_EXTENSIONS.has(extension))) {
		return null;
	}
	const location = isLocalPath ? href.slice(path.length) : "";
	return { icon: { kind: "file", fileName }, label: fileName + location };
};

const UNFURLERS: LinkUnfurler[] = [
	supersetApp,
	githubReference,
	linearIssue,
	googleDocs,
	huggingfaceFile,
	service,
	file,
];

export function unfurlLink(
	href: string,
	isLocalPath: boolean,
	webUrl: string,
): LinkUnfurl | null {
	let url: URL | null = null;
	if (!isLocalPath) {
		try {
			url = new URL(href);
		} catch {}
		if (url && url.protocol !== "http:" && url.protocol !== "https:") {
			return null;
		}
	}
	const target = { href, url, isLocalPath };
	for (const unfurler of UNFURLERS) {
		const unfurl = unfurler(target, webUrl);
		if (unfurl) return unfurl;
	}
	return null;
}
