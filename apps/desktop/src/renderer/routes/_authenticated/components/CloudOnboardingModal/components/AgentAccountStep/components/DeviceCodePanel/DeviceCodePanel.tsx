import { Trans, useLingui } from "@lingui/react/macro";
import { recordingMaskProps } from "@superset/shared/posthog-privacy";
import { Button } from "@superset/ui/button";
import { Spinner } from "@superset/ui/spinner";
import { HiOutlineArrowTopRightOnSquare } from "react-icons/hi2";
import { LuCheck, LuCopy, LuRotateCcw } from "react-icons/lu";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";

interface DeviceCodePanelProps {
	/** Null while the code is on its way. */
	userCode: string | null;
	failure?: string | null;
	onOpenChatgptSettings: () => void;
	onOpenSignInPage: () => void;
	onRestart: () => void;
}

export function DeviceCodePanel({
	userCode,
	failure = null,
	onOpenChatgptSettings,
	onOpenSignInPage,
	onRestart,
}: DeviceCodePanelProps) {
	const { t } = useLingui();
	const { copyToClipboard, copied } = useCopyToClipboard();
	return (
		<div className="flex flex-col gap-4 rounded-md border border-border px-4 py-4 text-sm">
			<div className="flex flex-col items-start gap-2">
				<p>
					<Trans>Enter this code on the ChatGPT sign-in page:</Trans>
				</p>
				<div className="flex items-center gap-2">
					<span
						{...recordingMaskProps}
						className="flex h-10 min-w-32 items-center justify-center rounded-md border border-border bg-background px-3 font-mono text-lg tracking-wider"
					>
						{userCode ??
							(failure ? (
								<span className="text-muted-foreground">—</span>
							) : (
								<Spinner className="size-4" />
							))}
					</span>
					<Button
						aria-label={t({ message: "Copy code" })}
						className="size-8 text-muted-foreground"
						disabled={!userCode}
						onClick={() => userCode && void copyToClipboard(userCode)}
						size="icon"
						variant="ghost"
					>
						{copied ? (
							<LuCheck className="size-3.5 text-green-500" />
						) : (
							<LuCopy className="size-3.5" />
						)}
					</Button>
				</div>
				<Button
					disabled={!userCode}
					onClick={() => {
						if (userCode) void copyToClipboard(userCode);
						onOpenSignInPage();
					}}
					size="sm"
				>
					<HiOutlineArrowTopRightOnSquare className="size-4" />
					<Trans>Copy code and open sign-in page</Trans>
				</Button>
			</div>
			{failure ? (
				<div className="flex flex-col gap-2 text-xs" role="alert">
					<span {...recordingMaskProps} className="text-destructive">
						{failure}
					</span>
					<span className="text-muted-foreground">
						<Trans>
							If ChatGPT says device code sign-in is off, turn it on in ChatGPT
							settings and start again.
						</Trans>
					</span>
					<div className="flex items-center gap-2">
						<Button onClick={onOpenChatgptSettings} size="sm" variant="outline">
							<HiOutlineArrowTopRightOnSquare className="size-4" />
							<Trans>Open ChatGPT settings</Trans>
						</Button>
						<Button onClick={onRestart} size="sm" variant="ghost">
							<LuRotateCcw className="size-3.5" />
							<Trans>Start again</Trans>
						</Button>
					</div>
				</div>
			) : (
				<div className="flex items-center gap-2 text-xs text-muted-foreground">
					<span className="flex flex-1 items-center gap-2">
						<Spinner className="size-3.5" />
						<Trans>Waiting for you to approve in the browser.</Trans>
					</span>
					<Button onClick={onRestart} size="sm" variant="ghost">
						<LuRotateCcw className="size-3.5" />
						<Trans>Restart</Trans>
					</Button>
				</div>
			)}
		</div>
	);
}
