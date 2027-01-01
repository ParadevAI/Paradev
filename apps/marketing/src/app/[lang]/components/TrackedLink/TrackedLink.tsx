"use client";

import type { ComponentProps } from "react";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { track } from "@/lib/analytics";

type TrackedLinkProps = ComponentProps<typeof LocaleLink> & {
	event: string;
	properties?: Record<string, unknown>;
};

export function TrackedLink({
	event,
	properties,
	onClick,
	...linkProps
}: TrackedLinkProps) {
	return (
		<LocaleLink
			{...linkProps}
			onClick={(clickEvent) => {
				track(event, properties);
				onClick?.(clickEvent);
			}}
		/>
	);
}
