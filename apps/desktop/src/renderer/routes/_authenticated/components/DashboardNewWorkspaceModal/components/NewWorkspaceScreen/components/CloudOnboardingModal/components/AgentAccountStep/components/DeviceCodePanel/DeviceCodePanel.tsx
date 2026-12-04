import { Trans, useLingui } from "@lingui/react/macro";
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
			<ol className="flex flex-col gap-4">
				<li className="flex gap-2">
					<span className="w-4 shrink-0 text-muted-foreground tabular-nums">
						1.
					</span>
					<div className="flex flex-col items-start gap-2">
						<p>
							<Trans>Turn on device code sign-in for Codex.</Trans>
						</p>
						<Button onClick={onOpenChatgptSettings} size="sm" variant="outline">
							<HiOutlineArrowTopRightOnSquare className="size-4" />
							<Trans>Open ChatGPT settings</Trans>
						</Button>
					</div>
				</li>
				<li className="flex gap-2">
					<span className="w-4 shrink-0 text-muted-foreground tabular-nums">
						2.
					</span>
					<div className="flex flex-col items-start gap-2">
						<p>
							<Trans>Open the ChatGPT sign-in page.</Trans>
						</p>
						<Button
							disabled={!userCode}
							onClick={onOpenSignInPage}
							size="sm"
							variant="outline"
						>
							<HiOutlineArrowTopRightOnSquare className="size-4" />
							<Trans>Open sign-in page</Trans>
						</Button>
					</div>
				</li>
				<li className="flex gap-2">
					<span className="w-4 shrink-0 text-muted-foreground tabular-nums">
						3.
					</span>
					<div className="flex flex-col items-start gap-2">
						<p>
							<Trans>Enter this code when it asks for one:</Trans>
						</p>
						<div className="flex items-center gap-2">
							<span className="flex h-9 min-w-28 items-center justify-center rounded-md border border-border bg-background px-3 font-mono text-base tracking-wider">
								{userCode ?? <Spinner className="size-4" />}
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
					</div>
				</li>
			</ol>
			<div className="flex items-center gap-2 text-xs text-muted-foreground">
				{failure ? (
					<span className="flex-1 text-destructive" role="alert">
						{failure}
					</span>
				) : (
					<span className="flex flex-1 items-center gap-2">
						<Spinner className="size-3.5" />
						<Trans>Waiting for you to approve. Keep this window open.</Trans>
					</span>
				)}
				<Button onClick={onRestart} size="sm" variant="ghost">
					<LuRotateCcw className="size-3.5" />
					<Trans>Restart</Trans>
				</Button>
			</div>
		</div>
	);
}
