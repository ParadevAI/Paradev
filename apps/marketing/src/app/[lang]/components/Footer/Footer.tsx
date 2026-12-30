"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import {
	isSupportedLocale,
	LOCALE_COOKIE,
	LOCALE_LABELS,
	SUPPORTED_LOCALES,
	type SupportedLocale,
} from "@superset/i18n";
import { COMPANY } from "@superset/shared/constants";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { m } from "framer-motion";
import { ArrowUpRight, Check, ChevronDown, Languages } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { FaApple, FaGooglePlay } from "react-icons/fa";
import { track } from "@/lib/analytics";
import { ParadevLogo } from "../ParadevLogo";
import { Soc2Badge } from "../Soc2Badge";
import { SocialLinks } from "../SocialLinks";
import { CookieSettingsButton } from "./components/CookieSettingsButton";

const CTASection = dynamic(() =>
	import("./components/CTASection").then((mod) => mod.CTASection),
);
const BlackFridayCTA = dynamic(() =>
	import("./components/BlackFridayCTA").then((mod) => mod.BlackFridayCTA),
);

interface FooterLink {
	href: string;
	label: ReactNode;
	external?: boolean;
}

const PRODUCT_LINKS: FooterLink[] = [
	{
		href: "/download",
		label: <Trans>Download</Trans>,
	},
	{
		href: "/mobile",
		label: <Trans>Mobile</Trans>,
	},
	{
		href: "/pages",
		label: <Trans>Pages</Trans>,
	},
	{
		href: "/automations",
		label: <Trans>Automations</Trans>,
	},
	{
		href: "/browser",
		label: <Trans>Browser</Trans>,
	},
	{
		href: "/leaderboard",
		label: <Trans>Leaderboard</Trans>,
	},
	{
		href: "/#how-it-works",
		label: <Trans>How it works</Trans>,
	},
	{
		href: "/#features",
		label: <Trans>Features</Trans>,
	},
	{
		href: "/#security",
		label: <Trans>Security</Trans>,
	},
	{ href: "/mcp-install", label: "MCP" },
	{
		href: "/marketplace",
		label: <Trans>Marketplace</Trans>,
	},
	{
		href: "/compare",
		label: <Trans>Compare</Trans>,
	},
];

const COMPANY_LINKS: FooterLink[] = [
	{
		href: "/team",
		label: <Trans>About</Trans>,
	},
	{
		href: "/contact",
		label: <Trans>Contact</Trans>,
	},
	{
		href: "/careers",
		label: <Trans>Careers</Trans>,
	},
	{
		href: "/press",
		label: <Trans>Press</Trans>,
	},
	{
		href: "/media",
		label: <Trans>Media kit</Trans>,
	},
	{
		href: COMPANY.STATUS_URL,
		label: <Trans>Status</Trans>,
		external: true,
	},
];

const RESOURCE_LINKS: FooterLink[] = [
	{
		href: COMPANY.DOCS_URL,
		label: <Trans>Documentation</Trans>,
		external: true,
	},
	{
		href: "/pricing",
		label: <Trans>Pricing</Trans>,
	},
	{
		href: "/blog",
		label: <Trans>Blog</Trans>,
	},
	{
		href: "/parallel-coding-agents",
		label: <Trans>Parallel agents guide</Trans>,
	},
	{
		href: "/agent-orchestration",
		label: <Trans>Orchestration guide</Trans>,
	},
	{
		href: "/community",
		label: <Trans>Community</Trans>,
	},
	{
		href: "/enterprise",
		label: <Trans>Enterprise</Trans>,
	},
	{
		href: "/changelog",
		label: <Trans>Changelog</Trans>,
	},
	{
		href: "/roadmap",
		label: <Trans>Roadmap</Trans>,
	},
];

const LEGAL_LINKS: FooterLink[] = [
	{
		href: "/security",
		label: <Trans>Security</Trans>,
	},
	{
		href: "/terms",
		label: <Trans>Terms</Trans>,
	},
	{
		href: "/privacy",
		label: <Trans>Privacy</Trans>,
	},
	{
		href: "/dpa",
		label: <Trans>DPA</Trans>,
	},
	{
		href: `${COMPANY.GITHUB_URL}/blob/main/LICENSE.md`,
		label: <Trans>MIT License</Trans>,
		external: true,
	},
];

const AD_LANDING_PATHS = new Set([
	"/land/claude-squad-alternative",
	"/land/conductor-alternative",
	"/land/vibe-kanban-alternative",
]);

export function Footer({
	locale,
	year,
}: {
	locale?: SupportedLocale;
	year: number;
}) {
	const pathname = usePathname();
	if (pathname === "/download") return null;
	const [, firstSegment = "", ...restSegments] = pathname.split("/");
	const barePath = isSupportedLocale(firstSegment)
		? `/${restSegments.join("/")}`
		: pathname;
	// Ad landing pages end with their own CTA, so the footer skips its own.
	const isAdLanding = AD_LANDING_PATHS.has(barePath);

	return (
		<footer
			className={`paper relative flex flex-col border-t border-border bg-background ${isAdLanding ? "pt-16" : ""}`}
		>
			{!isAdLanding && (
				<div className="mb-14 flex items-center border-border border-b sm:mb-20">
					{barePath === "/land/black-friday" ? (
						<BlackFridayCTA />
					) : (
						<CTASection />
					)}
				</div>
			)}
			<m.div
				initial={{ opacity: 0 }}
				whileInView={{ opacity: 1 }}
				viewport={{ once: true }}
				transition={{ duration: 0.5 }}
				className="mx-auto w-full max-w-7xl px-6 pb-10 sm:px-8"
			>
				<div className="grid grid-cols-2 gap-x-10 gap-y-12 md:grid-cols-[auto_auto_auto] md:justify-between md:gap-x-16 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] xl:gap-x-20">
					<div className="col-span-2 flex flex-col gap-6 md:col-span-3 md:flex-row md:items-center md:gap-10 lg:col-span-1 lg:flex-col lg:items-start lg:gap-6">
						<Link
							href="/"
							className="inline-block w-max text-foreground transition-colors hover:text-foreground/80"
						>
							<ParadevLogo />
						</Link>
						<Link
							href={
								!locale || locale === "en"
									? "/blog/superset-is-now-paradev"
									: `/${locale}/blog/superset-is-now-paradev`
							}
							className="max-w-[17rem] text-pretty text-sm text-muted-foreground hover:text-foreground"
						>
							<Trans>
								Superset is now Paradev. Also, we raised an $11.5M seed
							</Trans>
						</Link>
						<div className="-ml-1 flex items-center gap-2 sm:-ml-2">
							<SocialLinks />
							<a
								href={COMPANY.APP_STORE_URL}
								target="_blank"
								rel="noopener noreferrer"
								aria-label="App Store"
								className="text-muted-foreground hover:text-foreground transition-colors p-1 sm:p-2"
								onClick={() =>
									track("mobile_store_clicked", {
										store: "app_store",
										source: "footer",
									})
								}
							>
								<FaApple aria-hidden="true" className="size-5" />
							</a>
							<a
								href={COMPANY.PLAY_STORE_URL}
								target="_blank"
								rel="noopener noreferrer"
								aria-label="Google Play"
								className="text-muted-foreground hover:text-foreground transition-colors p-1 sm:p-2"
								onClick={() =>
									track("mobile_store_clicked", {
										store: "google_play",
										source: "footer",
									})
								}
							>
								<FaGooglePlay aria-hidden="true" className="size-4" />
							</a>
						</div>
						<a
							href={COMPANY.TRUST_URL}
							target="_blank"
							rel="noopener noreferrer"
							className="w-max text-muted-foreground transition-colors hover:text-foreground"
						>
							<Soc2Badge size={80} />
						</a>
					</div>

					<FooterColumn
						title={<Trans>Product</Trans>}
						links={PRODUCT_LINKS}
						split
					/>
					<FooterColumn title={<Trans>Company</Trans>} links={COMPANY_LINKS} />
					<FooterColumn
						title={<Trans>Resources</Trans>}
						links={RESOURCE_LINKS}
					/>
				</div>

				<div className="mt-12 flex flex-col gap-4 border-t [@media(max-height:800px)]:mt-8 border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
					<div className="flex flex-wrap items-center gap-x-6 gap-y-3">
						<p className="text-sm text-muted-foreground">
							<Trans>© {year} Superset Inc.</Trans>
						</p>
						<FooterLanguageSwitcher locale={locale} />
					</div>
					<ul className="flex flex-wrap items-center gap-x-6 gap-y-3">
						{LEGAL_LINKS.map((link) => (
							<li key={link.href}>
								<FooterLinkItem link={link} />
							</li>
						))}
						<li>
							<CookieSettingsButton />
						</li>
					</ul>
				</div>
			</m.div>
		</footer>
	);
}

function FooterColumn({
	title,
	links,
	split = false,
}: {
	title: ReactNode;
	links: FooterLink[];
	split?: boolean;
}) {
	return (
		<div
			className={`flex flex-col gap-4 ${split ? "col-span-2 md:col-span-1" : ""}`}
		>
			<p className="font-mono text-xs tracking-wider uppercase text-foreground">
				{title}
			</p>
			<ul
				className={
					split
						? "grid grid-flow-col grid-cols-2 gap-x-10 gap-y-2 md:gap-x-16"
						: "flex flex-col gap-2"
				}
				style={
					split
						? {
								gridTemplateRows: `repeat(${Math.ceil(links.length / 2)}, auto)`,
							}
						: undefined
				}
			>
				{links.map((link) => (
					<li key={link.href}>
						<FooterLinkItem link={link} />
					</li>
				))}
			</ul>
		</div>
	);
}

function FooterLinkItem({ link }: { link: FooterLink }) {
	const className =
		"group inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground";
	if (link.external) {
		return (
			<a
				href={link.href}
				target="_blank"
				rel="noopener noreferrer"
				className={className}
			>
				{link.label}
				<ArrowUpRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
			</a>
		);
	}
	return (
		<Link href={link.href} className={className}>
			{link.label}
		</Link>
	);
}

function FooterLanguageSwitcher({ locale }: { locale?: SupportedLocale }) {
	const { t, i18n } = useLingui();
	const pathname = usePathname() ?? "/";
	// The server passes the URL's locale; every switch is a full navigation,
	// so the value never changes within a page's lifetime and needs no
	// subscription. The i18n fallback covers renders outside the [lang] tree.
	const current = locale ?? (i18n.locale as SupportedLocale);
	// The URL carries the locale, so applying a choice is a navigation: strip
	// any current locale prefix, then go to the same page under the new one
	// (bare for English). The cookie still records the choice for the
	// client-resolved apps (docs, web).
	const selectLocale = (next: SupportedLocale) => {
		track("language_switched", { from: current, to: next, surface: "footer" });
		const segments = pathname.split("/");
		const barePath = isSupportedLocale(segments[1] ?? "")
			? `/${segments.slice(2).join("/")}`
			: pathname;
		// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is still not available in all supported browsers, and the page navigates immediately after this write.
		document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
		window.location.assign(
			next === "en"
				? barePath || "/"
				: `/${next}${barePath === "/" ? "" : barePath}`,
		);
	};
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger
				aria-label={`${t({
					message: "Language",
				})}: ${LOCALE_LABELS[current]}`}
				className="group flex w-max cursor-pointer items-center gap-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:text-foreground"
			>
				<Languages aria-hidden className="size-4 shrink-0" />
				<span lang={current}>{LOCALE_LABELS[current]}</span>
				<ChevronDown
					aria-hidden
					className="size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-180"
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				side="bottom"
				align="start"
				sideOffset={8}
				className="max-h-[min(38rem,var(--radix-dropdown-menu-content-available-height))] w-48 overflow-y-auto rounded-[5px] border border-border bg-background p-1 shadow-lg"
			>
				{SUPPORTED_LOCALES.map((option) => (
					<DropdownMenuItem
						key={option}
						lang={option}
						aria-current={option === current || undefined}
						onClick={() => {
							// Re-selecting the active locale would be a pointless
							// full navigation to the same URL.
							if (option !== current) selectLocale(option);
						}}
						className="flex cursor-pointer items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-sm"
					>
						{LOCALE_LABELS[option]}
						{option === current && (
							<Check aria-hidden className="size-3.5 shrink-0" />
						)}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
