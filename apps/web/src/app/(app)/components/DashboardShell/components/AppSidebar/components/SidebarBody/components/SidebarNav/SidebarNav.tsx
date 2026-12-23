"use client";

import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import { FlagGate } from "./components/FlagGate";
import { NAV_ITEMS } from "./constants";

function isNavItemActive(pathname: string, href: string) {
	return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
	const pathname = usePathname();
	const { i18n } = useLingui();

	return (
		<nav className="flex flex-col gap-px px-2">
			{NAV_ITEMS.map((item) => {
				const isActive = isNavItemActive(pathname, item.href);
				const Icon = item.icon;
				const NavLink = item.reloadDocument ? "a" : Link;
				const link = (
					<NavLink
						key={item.href}
						href={item.href}
						aria-current={isActive ? "page" : undefined}
						onClick={onNavigate}
						className={cn(
							"flex h-7 items-center gap-2 rounded-md px-2 text-[13px] font-medium transition-colors",
							isActive
								? "bg-fill-selected text-foreground"
								: "text-muted-foreground hover:bg-fill-hover hover:text-foreground",
						)}
					>
						<Icon
							className="size-4 shrink-0 text-muted-foreground"
							strokeWidth={1.5}
						/>
						<span className="flex-1 truncate text-left">
							{i18n._(item.label)}
						</span>
					</NavLink>
				);
				return item.flag ? (
					<Suspense key={item.href} fallback={null}>
						<FlagGate flag={item.flag}>{link}</FlagGate>
					</Suspense>
				) : (
					link
				);
			})}
		</nav>
	);
}
