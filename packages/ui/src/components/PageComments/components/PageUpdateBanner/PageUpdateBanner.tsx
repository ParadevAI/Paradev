"use client";

import { Trans } from "@lingui/react/macro";
import { Sparkles } from "lucide-react";
import { Button } from "../../../ui/button";

interface PageUpdateBannerProps {
	version: number;
	onView: () => void;
}

export function PageUpdateBanner({ version, onView }: PageUpdateBannerProps) {
	return (
		<output className="flex h-9 shrink-0 items-center justify-center gap-3 border-b bg-muted/40 px-3 text-xs">
			<span className="flex min-w-0 items-center gap-1.5">
				<Sparkles className="size-3.5 shrink-0 text-muted-foreground" />
				<Trans>Version {version} is available</Trans>
			</span>
			<Button size="xs" onClick={onView}>
				<Trans>View</Trans>
			</Button>
		</output>
	);
}
