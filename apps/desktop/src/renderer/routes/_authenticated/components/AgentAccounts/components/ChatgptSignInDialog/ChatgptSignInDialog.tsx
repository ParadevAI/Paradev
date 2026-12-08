import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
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
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-sm">
				<DialogHeader>
					<DialogTitle>
						<Trans>Sign in with ChatGPT</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>
							Open the sign-in page and enter this code. Codex then uses this
							account on this machine and in cloud workspaces.
						</Trans>
					</DialogDescription>
				</DialogHeader>
				{failure ? (
					<p className="text-sm text-destructive">{failure}</p>
				) : code ? (
					<div className="space-y-3">
						<div className="rounded-md border bg-muted/40 py-3 text-center font-mono text-xl tracking-widest">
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
				<DialogFooter>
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
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
