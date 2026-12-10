"use client";

import { Trans } from "@lingui/react/macro";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { cn } from "../../../../lib/utils";
import { Button } from "../../../ui/button";

interface PageUpdateBannerProps {
	version: number | null;
	onView: () => void;
}

export function PageUpdateBanner({
	version: offered,
	onView,
}: PageUpdateBannerProps) {
	const [version, setVersion] = useState(offered);
	if (offered !== null && offered !== version) setVersion(offered);
	const open = offered !== null;

	return (
		<div
			aria-hidden={!open}
			inert={!open}
			className={cn(
				"grid shrink-0 transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
				open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
			)}
		>
			<div className="min-h-0 overflow-hidden">
				{version !== null ? (
					<output className="flex h-9 items-center justify-center gap-3 border-b bg-muted/40 px-3 text-xs">
						<span className="flex min-w-0 items-center gap-1.5">
							<Sparkles className="size-3.5 shrink-0 text-muted-foreground" />
							<span className="truncate">
								<Trans>Version {version} is available</Trans>
							</span>
						</span>
						<Button size="xs" className="shrink-0" onClick={onView}>
							<Trans>View</Trans>
						</Button>
					</output>
				) : null}
			</div>
		</div>
	);
}
