import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { IconType } from "react-icons";
import { FaGithub } from "react-icons/fa";
import { LuDrama, LuPuzzle } from "react-icons/lu";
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
import {
	getPresetIcon,
	usePresetIcon,
} from "renderer/assets/app-icons/preset-icons";
import airtableIconUrl from "renderer/assets/icons/airtable-icon.png";
import apifyIconUrl from "renderer/assets/icons/apify-icon.png";
import axiomIconUrl from "renderer/assets/icons/axiom-icon.png";
import beeperIconUrl from "renderer/assets/icons/beeper-icon.png";
import circlebackIconUrl from "renderer/assets/icons/circleback-icon.png";
import clerkIconUrl from "renderer/assets/icons/clerk-icon.svg";
import clickupIconUrl from "renderer/assets/icons/clickup-icon.png";
import exaIconUrl from "renderer/assets/icons/exa-icon.svg";
import figmaIconUrl from "renderer/assets/icons/figma-icon.svg";
import gitlabIconUrl from "renderer/assets/icons/gitlab-icon.png";
import gmailIconUrl from "renderer/assets/icons/gmail-icon.svg";
import googleCalendarIconUrl from "renderer/assets/icons/google-calendar-icon.svg";
import grafanaIconUrl from "renderer/assets/icons/grafana-icon.png";
import granolaIconUrl from "renderer/assets/icons/granola-icon.svg";
import huggingfaceIconUrl from "renderer/assets/icons/huggingface-icon.svg";
import miroIconUrl from "renderer/assets/icons/miro-icon.svg";
import mondayIconUrl from "renderer/assets/icons/monday-icon.svg";
import neonIconUrl from "renderer/assets/icons/neon-icon.png";
import postmanIconUrl from "renderer/assets/icons/postman-icon.svg";
import serpapiIconUrl from "renderer/assets/icons/serpapi-icon.svg";
import slackIconUrl from "renderer/assets/icons/slack-icon.svg";
import stripeIconUrl from "renderer/assets/icons/stripe-icon.svg";
import ynabIconUrl from "renderer/assets/icons/ynab-icon.png";
import { AhrefsIcon } from "./components/AhrefsIcon";
import { AmplitudeIcon } from "./components/AmplitudeIcon";
import { ApolloIcon } from "./components/ApolloIcon";
import { AttioIcon } from "./components/AttioIcon";
import { AutumnIcon } from "./components/AutumnIcon";
import { Context7Icon } from "./components/Context7Icon";
import { FirecrawlIcon } from "./components/FirecrawlIcon";
import { InngestIcon } from "./components/InngestIcon";
import { LaunchDarklyIcon } from "./components/LaunchDarklyIcon";
import { NetlifyIcon } from "./components/NetlifyIcon";
import { PeecIcon } from "./components/PeecIcon";
import { RailwayIcon } from "./components/RailwayIcon";
import { ResendIcon } from "./components/ResendIcon";
import { SanityIcon } from "./components/SanityIcon";
import { SazabiIcon } from "./components/SazabiIcon";
import { SuperhumanIcon } from "./components/SuperhumanIcon";
import { TavilyIcon } from "./components/TavilyIcon";
import { TraceRootIcon } from "./components/TraceRootIcon";
import { WisprIcon } from "./components/WisprIcon";
import { ZapierIcon } from "./components/ZapierIcon";

/**
 * Per-plugin brand icons. Icons stay per-app rather than in the shared
 * catalog (same split as INTEGRATIONS — packages/shared isn't React-aware).
 * Every mark sits at one size inside the same tile, so a logo that ships its
 * own square art reads no larger than a transparent one. Black-mark brands
 * stay on the foreground token so they invert with the theme.
 */
function ownEntry<T>(map: Record<string, T>, key: string): T | undefined {
	return Object.hasOwn(map, key) ? map[key] : undefined;
}

const IMAGE_ICONS: Record<string, string> = {
	airtable: airtableIconUrl,
	apify: apifyIconUrl,
	axiom: axiomIconUrl,
	beeper: beeperIconUrl,
	figma: figmaIconUrl,
	gitlab: gitlabIconUrl,
	slack: slackIconUrl,
	neon: neonIconUrl,
	circleback: circlebackIconUrl,
	clerk: clerkIconUrl,
	clickup: clickupIconUrl,
	huggingface: huggingfaceIconUrl,
	gmail: gmailIconUrl,
	stripe: stripeIconUrl,
	ynab: ynabIconUrl,
	grafana: grafanaIconUrl,
	granola: granolaIconUrl,
	miro: miroIconUrl,
	monday: mondayIconUrl,
	postman: postmanIconUrl,
	exa: exaIconUrl,
	serpapi: serpapiIconUrl,
	"google-calendar": googleCalendarIconUrl,
};

const PLUGIN_ICONS: Record<string, { icon: IconType; color?: string }> = {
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

/**
 * The same artwork PluginIcon shows, as a URL for chips that cannot render a
 * component. Glyph brands are rendered to an inline SVG in the theme's
 * foreground so the chip matches the menu entry.
 */
export function getPluginIconUrl(
	pluginName: string,
	isDark: boolean,
): string | undefined {
	if (pluginName === "superset") return getPresetIcon("superset", isDark);
	const artwork = ownEntry(IMAGE_ICONS, pluginName);
	if (artwork !== undefined) return artwork;
	const entry = ownEntry(PLUGIN_ICONS, pluginName);
	const Icon = entry?.icon ?? LuPuzzle;
	const svg = renderToStaticMarkup(
		<Icon color={entry?.color ?? (isDark ? "#fafafa" : "#18181b")} />,
	);
	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

interface PluginIconProps {
	pluginName: string;
	/** The manifest's `interface.icon`: a built-in icon key, used when the name has none. */
	icon?: string;
	/** Artwork the plugin ships in its own tree, used when no built-in icon matches. */
	iconUrl?: string | null;
	className?: string;
}

function builtInKey(pluginName: string, icon: string | undefined) {
	const known = (key: string) =>
		Object.hasOwn(IMAGE_ICONS, key) || Object.hasOwn(PLUGIN_ICONS, key);
	if (known(pluginName)) return pluginName;
	if (icon !== undefined && known(icon)) return icon;
	return undefined;
}

export function PluginIcon({
	pluginName,
	icon,
	iconUrl,
	className,
}: PluginIconProps) {
	const supersetIcon = usePresetIcon("superset");
	const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
	const size = className ?? "size-9";

	if (pluginName === "superset") {
		return (
			<img
				src={supersetIcon}
				alt=""
				className={cn("shrink-0 rounded-lg object-cover", size)}
			/>
		);
	}

	const key = builtInKey(pluginName, icon);
	const candidate =
		key !== undefined ? ownEntry(IMAGE_ICONS, key) : iconUrl || undefined;
	const imageIcon = candidate !== brokenUrl ? candidate : undefined;
	const entry = key !== undefined ? ownEntry(PLUGIN_ICONS, key) : undefined;
	const Icon = entry?.icon ?? LuPuzzle;
	return (
		<div
			className={cn(
				"@container flex shrink-0 items-center justify-center rounded-lg bg-muted/40 text-foreground",
				size,
			)}
		>
			{imageIcon !== undefined ? (
				<img
					src={imageIcon}
					alt=""
					onError={() => setBrokenUrl(imageIcon)}
					className="size-3/5 object-contain @max-[1.5rem]:size-5/6"
				/>
			) : (
				<Icon
					aria-hidden
					className="size-3/5 @max-[1.5rem]:size-5/6"
					style={entry?.color ? { color: entry.color } : undefined}
				/>
			)}
		</div>
	);
}
