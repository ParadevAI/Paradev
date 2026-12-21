import { Trans } from "@lingui/react/macro";
import { recordingMaskProps } from "@superset/shared/posthog-privacy";
import { Button } from "@superset/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@superset/ui/sheet";
import { Spinner } from "@superset/ui/spinner";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import { useChatgptDeviceSignIn } from "renderer/routes/_authenticated/hooks/useChatgptDeviceSignIn";

export function ChatgptSignInDialog({
	hostUrl,
	open,
	onOpenChange,
	onSignedIn,
}: {
	hostUrl: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSignedIn: () => void;
}) {
	const { code, failure } = useChatgptDeviceSignIn({
		hostUrl,
		enabled: open,
		onConnected: onSignedIn,
	});

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent className="w-full overflow-y-auto p-5 sm:max-w-xl">
				<SheetHeader className="p-0 pr-6">
					<SheetTitle>
						<Trans>Sign in with ChatGPT</Trans>
					</SheetTitle>
					<SheetDescription>
						<Trans>
							Open the sign-in page and enter this code. Codex then uses this
							account on this machine and in cloud workspaces.
						</Trans>
					</SheetDescription>
				</SheetHeader>
				{failure ? (
					<p className="text-sm text-destructive">{failure}</p>
				) : code ? (
					<div className="space-y-3">
						<div
							{...recordingMaskProps}
							className="rounded-md border bg-muted/40 py-3 text-center font-mono text-xl tracking-widest"
						>
							{code.userCode}
						</div>
						<p className="flex items-center gap-2 text-xs text-muted-foreground">
							<Spinner className="size-3" />
							<Trans>Waiting for you to finish in the browser…</Trans>
						</p>
					</div>
				) : (
					<p className="flex items-center gap-2 text-sm text-muted-foreground">
						<Spinner className="size-4" />
						<Trans>Getting a code…</Trans>
					</p>
				)}
				<SheetFooter className="mt-auto border-t px-0 pb-0">
					<Button variant="ghost" onClick={() => onOpenChange(false)}>
						<Trans>Cancel</Trans>
					</Button>
					<Button
						disabled={!code}
						onClick={() => {
							if (!code) return;
							void navigator.clipboard.writeText(code.userCode);
							electronTrpcClient.external.openUrl
								.mutate(code.verificationUrl)
								.catch(() => {});
						}}
					>
						<Trans>Copy code and open</Trans>
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}
