import { Trans } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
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
import { useEffect, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { electronTrpcClient } from "renderer/lib/trpc-client";

interface DeviceCode {
	id: string;
	userCode: string;
	verificationUrl: string;
	intervalSeconds: number;
}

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
	const [code, setCode] = useState<DeviceCode | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) {
			setCode(null);
			setError(null);
			return;
		}
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const client = getHostServiceClientByUrl(hostUrl).agentRouter;
		const poll = (device: DeviceCode) => {
			timer = setTimeout(async () => {
				try {
					const result = await client.pollChatgptSignIn.mutate({
						id: device.id,
					});
					if (stopped) return;
					if (result.status === "done") {
						onSignedIn();
						return;
					}
					poll(device);
				} catch (cause) {
					if (!stopped) setError(errorMessage(cause));
				}
			}, device.intervalSeconds * 1000);
		};
		client.startChatgptSignIn
			.mutate({})
			.then((device) => {
				if (stopped) return;
				setCode(device);
				poll(device);
			})
			.catch((cause) => {
				if (!stopped) setError(errorMessage(cause));
			});
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}, [open, hostUrl, onSignedIn]);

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
				{error ? (
					<p className="text-sm text-destructive">{error}</p>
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
