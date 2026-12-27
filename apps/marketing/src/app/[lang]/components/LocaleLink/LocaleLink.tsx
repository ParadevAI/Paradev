"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { useLocalizeHref } from "@/app/[lang]/hooks/useLocalizeHref";

export function LocaleLink({ href, ...props }: ComponentProps<typeof Link>) {
	const localizeHref = useLocalizeHref();
	return (
		<Link
			{...props}
			href={typeof href === "string" ? localizeHref(href) : href}
		/>
	);
}
