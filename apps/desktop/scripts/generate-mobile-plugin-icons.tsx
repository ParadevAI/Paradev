import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import type { IconType } from "react-icons";
import { FaGithub } from "react-icons/fa";
import { LuDrama } from "react-icons/lu";
import {
	SiBetterstack,
	SiClickhouse,
	SiCloudflare,
	SiGooglechrome,
	SiGoogledocs,
	SiGooglesheets,
	SiLinear,
	SiNotion,
	SiPlanetscale,
	SiPosthog,
	SiPrisma,
	SiSentry,
	SiSupabase,
	SiVercel,
	SiWebflow,
} from "react-icons/si";
import { AhrefsIcon } from "../src/renderer/components/PluginIcon/components/AhrefsIcon";
import { AmplitudeIcon } from "../src/renderer/components/PluginIcon/components/AmplitudeIcon";
import { ApolloIcon } from "../src/renderer/components/PluginIcon/components/ApolloIcon";
import { AttioIcon } from "../src/renderer/components/PluginIcon/components/AttioIcon";
import { AutumnIcon } from "../src/renderer/components/PluginIcon/components/AutumnIcon";
import { Context7Icon } from "../src/renderer/components/PluginIcon/components/Context7Icon";
import { FirecrawlIcon } from "../src/renderer/components/PluginIcon/components/FirecrawlIcon";
import { InngestIcon } from "../src/renderer/components/PluginIcon/components/InngestIcon";
import { LaunchDarklyIcon } from "../src/renderer/components/PluginIcon/components/LaunchDarklyIcon";
import { NetlifyIcon } from "../src/renderer/components/PluginIcon/components/NetlifyIcon";
import { PeecIcon } from "../src/renderer/components/PluginIcon/components/PeecIcon";
import { RailwayIcon } from "../src/renderer/components/PluginIcon/components/RailwayIcon";
import { ResendIcon } from "../src/renderer/components/PluginIcon/components/ResendIcon";
import { SanityIcon } from "../src/renderer/components/PluginIcon/components/SanityIcon";
import { SazabiIcon } from "../src/renderer/components/PluginIcon/components/SazabiIcon";
import { SuperhumanIcon } from "../src/renderer/components/PluginIcon/components/SuperhumanIcon";
import { TavilyIcon } from "../src/renderer/components/PluginIcon/components/TavilyIcon";
import { TraceRootIcon } from "../src/renderer/components/PluginIcon/components/TraceRootIcon";
import { WisprIcon } from "../src/renderer/components/PluginIcon/components/WisprIcon";
import { ZapierIcon } from "../src/renderer/components/PluginIcon/components/ZapierIcon";

// Mirrors PLUGIN_ICONS and the SVG entries of IMAGE_ICONS in renderer/components/PluginIcon.
const GLYPHS: Record<string, { icon: IconType; color?: string }> = {
	ahrefs: { icon: AhrefsIcon, color: "#FF8D00" },
	amplitude: { icon: AmplitudeIcon, color: "#0052F2" },
	apollo: { icon: ApolloIcon },
	attio: { icon: AttioIcon },
	autumn: { icon: AutumnIcon },
	betterstack: { icon: SiBetterstack },
	clickhouse: { icon: SiClickhouse },
	cloudflare: { icon: SiCloudflare, color: "#F38020" },
	firecrawl: { icon: FirecrawlIcon, color: "#FA5D19" },
	github: { icon: FaGithub },
	inngest: { icon: InngestIcon },
	launchdarkly: { icon: LaunchDarklyIcon },
	netlify: { icon: NetlifyIcon },
	superhuman: { icon: SuperhumanIcon },
	notion: { icon: SiNotion },
	peec: { icon: PeecIcon },
	sentry: { icon: SiSentry },
	planetscale: { icon: SiPlanetscale },
	posthog: { icon: SiPosthog },
	prisma: { icon: SiPrisma },
	railway: { icon: RailwayIcon },
	resend: { icon: ResendIcon },
	sanity: { icon: SanityIcon },
	sazabi: { icon: SazabiIcon, color: "#FF0027" },
	linear: { icon: SiLinear },
	supabase: { icon: SiSupabase, color: "#3ECF8E" },
	tavily: { icon: TavilyIcon },
	traceroot: { icon: TraceRootIcon },
	context7: { icon: Context7Icon },
	playwright: { icon: LuDrama, color: "#2EAD33" },
	"chrome-devtools": { icon: SiGooglechrome, color: "#4285F4" },
	"google-docs": { icon: SiGoogledocs, color: "#4285F4" },
	"google-sheets": { icon: SiGooglesheets, color: "#0F9D58" },
	vercel: { icon: SiVercel },
	webflow: { icon: SiWebflow, color: "#146EF5" },
	wispr: { icon: WisprIcon },
	zapier: { icon: ZapierIcon, color: "#FF4F00" },
};

const SVG_FILES: Record<string, string> = {
	clerk: "clerk-icon.svg",
	figma: "figma-icon.svg",
	slack: "slack-icon.svg",
	gmail: "gmail-icon.svg",
	stripe: "stripe-icon.svg",
	miro: "miro-icon.svg",
	monday: "monday-icon.svg",
	postman: "postman-icon.svg",
	exa: "exa-icon.svg",
	serpapi: "serpapi-icon.svg",
	"google-calendar": "google-calendar-icon.svg",
};

const ASSETS = path.join(import.meta.dir, "../src/renderer/assets/icons");
const OUTPUT = path.join(
	import.meta.dir,
	"../../mobile/screens/(authenticated)/workspace/[id]/components/ChatRowView/components/ToolCallItem/components/PluginIcon/artwork.ts",
);

function clean(svg: string): string {
	return svg
		.replace(/<metadata>[\s\S]*?<\/metadata>/g, "")
		.replace(/<\?xml[^>]*>/g, "")
		.replace(/<svg([^>]*?)\s(width|height)="[^"]*"/g, "<svg$1")
		.replace(/<svg([^>]*?)\s(width|height)="[^"]*"/g, "<svg$1")
		.replace(/<svg([^>]*?)\sstyle="[^"]*"/g, "<svg$1")
		.replace(/\s+/g, " ")
		.trim();
}

const entry = (key: string, xml: string, color?: string) =>
	`\t${JSON.stringify(key)}: { xml: ${JSON.stringify(xml)}${color ? `, color: ${JSON.stringify(color)}` : ""} },`;

const lines = [
	...Object.entries(GLYPHS).map(([key, { icon: Icon, color }]) =>
		entry(key, clean(renderToStaticMarkup(<Icon />)), color),
	),
	...Object.entries(SVG_FILES).map(([key, file]) =>
		entry(key, clean(readFileSync(path.join(ASSETS, file), "utf8"))),
	),
];

writeFileSync(
	OUTPUT,
	`/** Generated by \`bun run generate:mobile-plugin-icons\` in apps/desktop; rerun it after changing the desktop PluginIcon set. Marks without a colour take the foreground. */\nexport const PLUGIN_SVGS: Record<string, { xml: string; color?: string }> = {\n${lines.join("\n")}\n};\n`,
);
