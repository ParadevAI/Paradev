import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Spinner } from "@superset/ui/spinner";
import { cn } from "@superset/ui/utils";
import { ArrowUpRight, RotateCcw } from "lucide-react";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import {
	CHATGPT_SECURITY_SETTINGS,
	useChatgptDeviceSignIn,
} from "renderer/routes/_authenticated/hooks/useChatgptDeviceSignIn";
import { FOCUS_RING } from "../../constants";
import { CopyStateIcon } from "../CopyStateIcon";

const CHATGPT_ADMIN_PERMISSIONS = "https://chatgpt.com/admin/permissions";
const CODE_PLACEHOLDER = "XXXX-XXXXX";

/**
 * Codex's device-code sign-in: OpenAI shows the person a page to approve
 * this code on, and the API collects the session once they have.
 */
export function ChatgptSignIn({
	plan,
	onConnected,
}: {
	plan: "personal" | "business";
	onConnected: (accountLabel: string | null) => void;
}) {
	const { t } = useLingui();
	const { copyToClipboard, copied } = useCopyToClipboard();
	const { code, failure, restart, isStarting } = useChatgptDeviceSignIn({
		onConnected,
	});

	const stepClass = "flex gap-2";
	const stepNumberClass = "w-4 shrink-0 text-muted-foreground tabular-nums";

	return (
		<div className="space-y-4">
			<ol className="space-y-4">
				<li className={stepClass}>
					<span className={stepNumberClass}>1.</span>
					<div className="space-y-2">
						{plan === "personal" ? (
							<>
								<p>
									<Trans>Turn on device code sign-in for Codex.</Trans>
								</p>
								<ExternalButton href={CHATGPT_SECURITY_SETTINGS}>
									<Trans>Open ChatGPT settings</Trans>
								</ExternalButton>
							</>
						) : (
							<>
								<p>
									<Trans>
										Your workspace admin turns on device code sign-in for Codex.
									</Trans>
								</p>
								<ExternalButton href={CHATGPT_ADMIN_PERMISSIONS}>
									<Trans>Open ChatGPT admin settings</Trans>
								</ExternalButton>
							</>
						)}
					</div>
				</li>
				<li className={stepClass}>
					<span className={stepNumberClass}>2.</span>
					<div className="space-y-2">
						<p>
							<Trans>Open OpenAI's device sign-in page.</Trans>
						</p>
						<ExternalButton
							disabled={!code}
							href={code?.verificationUrl ?? CHATGPT_SECURITY_SETTINGS}
						>
							<Trans>Open device sign-in</Trans>
						</ExternalButton>
					</div>
				</li>
				<li className={stepClass}>
					<span className={stepNumberClass}>3.</span>
					<div className="space-y-2">
						<p>
							<Trans>Enter this code when OpenAI asks for it:</Trans>
						</p>
						<div className="flex items-center gap-2">
							<button
								className={cn(
									"relative flex h-9 items-center rounded-md border border-border bg-background px-3 font-mono text-base tracking-wider hover:bg-accent disabled:hover:bg-background",
									FOCUS_RING,
								)}
								disabled={!code}
								onClick={() => code && void copyToClipboard(code.userCode)}
								type="button"
							>
								<span className={cn(!code && "invisible")}>
									{code?.userCode ?? CODE_PLACEHOLDER}
								</span>
								{code ? null : (
									<Spinner className="absolute inset-0 m-auto size-4" />
								)}
							</button>
							<button
								aria-label={t({ message: "Copy code" })}
								className={cn(
									"flex size-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:opacity-50",
									FOCUS_RING,
								)}
								disabled={!code}
								onClick={() => code && void copyToClipboard(code.userCode)}
								type="button"
							>
								<CopyStateIcon copied={copied} />
							</button>
						</div>
					</div>
				</li>
			</ol>
			<div className="flex items-center gap-3 text-muted-foreground">
				{failure ? (
					<span className="flex-1 text-destructive">{failure}</span>
				) : (
					<span className="flex flex-1 items-center gap-2">
						<Spinner className="size-3.5" />
						<Trans>Waiting for approval. Keep this dialog open.</Trans>
					</span>
				)}
				<Button
					className="gap-1.5"
					disabled={isStarting}
					onClick={() => void restart()}
					size="sm"
					variant="ghost"
				>
					<RotateCcw className="size-3.5" />
					<Trans>Restart</Trans>
				</Button>
			</div>
		</div>
	);
}

function ExternalButton({
	href,
	disabled,
	children,
}: {
	href: string;
	disabled?: boolean;
	children: React.ReactNode;
}) {
	return (
		<Button
			asChild
			className={cn("gap-1.5", disabled && "pointer-events-none opacity-50")}
			size="sm"
			variant="outline"
		>
			<a
				aria-disabled={disabled}
				href={href}
				rel="noreferrer"
				tabIndex={disabled ? -1 : undefined}
				target="_blank"
			>
				{children}
				<ArrowUpRight className="size-3.5" />
			</a>
		</Button>
	);
}
