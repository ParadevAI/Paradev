import { Trans } from "@lingui/react/macro";
import { recordingMaskProps } from "@superset/shared/posthog-privacy";
import { Button } from "@superset/ui/button";
import { Spinner } from "@superset/ui/spinner";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useState } from "react";
import { HiOutlineArrowTopRightOnSquare } from "react-icons/hi2";
import { LuCheck, LuCopy } from "react-icons/lu";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";

interface ClaudeSignInPanelProps {
	agentLabel: string;
	/** The link `claude setup-token` printed; null until it does. */
	signInUrl: string | null;
	onOpenSignInUrl: () => void;
	/** Runs `claude setup-token`, which opens the browser and prints the token. */
	terminal: ReactNode;
}

export function ClaudeSignInPanel({
	agentLabel,
	signInUrl,
	onOpenSignInUrl,
	terminal,
}: ClaudeSignInPanelProps) {
	const [showTerminal, setShowTerminal] = useState(false);
	const { copyToClipboard, copied } = useCopyToClipboard();
	return (
		<div className="relative flex flex-col gap-3 rounded-md border border-border px-4 py-4">
			<div className="flex items-start gap-2.5">
				<Spinner className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
				<div className="space-y-1">
					<p className="text-sm font-medium">
						<Trans>Finish signing in to {agentLabel} in your browser</Trans>
					</p>
					<p className="text-xs text-muted-foreground">
						<Trans>This window updates when you approve.</Trans>
					</p>
				</div>
			</div>
			<div className="flex flex-wrap items-center gap-2 pl-6.5">
				<Button
					disabled={!signInUrl}
					onClick={onOpenSignInUrl}
					size="sm"
					variant="outline"
				>
					<HiOutlineArrowTopRightOnSquare className="size-4" />
					<Trans>Open sign-in page</Trans>
				</Button>
				<Button
					disabled={!signInUrl}
					onClick={() => signInUrl && void copyToClipboard(signInUrl)}
					size="sm"
					variant="ghost"
				>
					{copied ? (
						<LuCheck className="size-3.5 text-green-500" />
					) : (
						<LuCopy className="size-3.5" />
					)}
					<Trans>Copy link</Trans>
				</Button>
				<Button
					className="ml-auto text-muted-foreground"
					onClick={() => setShowTerminal((shown) => !shown)}
					size="sm"
					variant="ghost"
				>
					{showTerminal ? (
						<Trans>Hide terminal</Trans>
					) : (
						<Trans>Asked for a code?</Trans>
					)}
				</Button>
			</div>
			<div
				{...recordingMaskProps}
				aria-hidden={!showTerminal}
				className={cn(
					"h-[180px] overflow-hidden rounded-md border border-border bg-background p-2",
					!showTerminal && "pointer-events-none invisible absolute inset-x-4",
				)}
			>
				{terminal}
			</div>
		</div>
	);
}
