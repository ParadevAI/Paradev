import { Trans, useLingui } from "@lingui/react/macro";
import type { PaneRegistry, WorkspaceStore } from "@superset/panes";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { type FormEvent, useState } from "react";
import { useHotkey } from "renderer/hotkeys";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import type { StoreApi } from "zustand";
import type { PaneViewerData } from "../../types";
import { describeJevLayout } from "./utils/describeJevLayout";
import { runJevIntent } from "./utils/runJevIntent";

const TYPESAFE_URL = "https://typesafe.ai";

type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

export function JevBar({
	workspaceId,
	store,
	rightStore,
	paneRegistry,
	sidebarOpen,
	addTerminalTab,
	mintTerminalId,
	getFocusedStore,
}: {
	workspaceId: string;
	store: PaneStore;
	rightStore: PaneStore;
	paneRegistry: PaneRegistry<PaneViewerData>;
	sidebarOpen: boolean;
	addTerminalTab: () => Promise<void>;
	mintTerminalId: () => string;
	getFocusedStore: () => PaneStore;
}) {
	const { t } = useLingui();
	const collections = useCollections();
	const [open, setOpen] = useState(false);
	const [text, setText] = useState("");
	const [note, setNote] = useState<string | null>(null);
	const utils = electronTrpc.useUtils();
	const hasKey = electronTrpc.jev.hasKey.useQuery(undefined, {
		enabled: open,
	});
	const setKey = electronTrpc.jev.setKey.useMutation();
	const ask = electronTrpc.jev.ask.useMutation();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const needsKey = hasKey.data === false;
	const isBusy = ask.isPending || setKey.isPending;

	useHotkey("OPEN_JEV_BAR", () => {
		setText("");
		setNote(null);
		setOpen((wasOpen) => !wasOpen);
	});

	const saveKey = async () => {
		try {
			await setKey.mutateAsync({ key: text });
			await utils.jev.hasKey.invalidate();
			setText("");
			setNote(null);
		} catch {
			setNote(t`Couldn't save the key on this computer.`);
		}
	};

	const runCommand = async () => {
		const focused = getFocusedStore().getState().getActivePane();
		const reply = await ask
			.mutateAsync({
				command: text,
				sidebarOpen,
				focused: focused
					? { tabId: focused.tabId, paneId: focused.pane.id }
					: null,
				tabs: describeJevLayout({
					store,
					rightStore,
					paneRegistry,
					numberedTitle: (number) => t`Tab ${number}`,
				}),
			})
			.catch(() => ({ status: "failed" as const }));

		switch (reply.status) {
			case "run":
				try {
					runJevIntent(reply.intent, {
						collections,
						workspaceId,
						store,
						addTerminalTab,
						mintTerminalId,
					});
					setOpen(false);
				} catch {
					setNote(t`That didn't work in this workspace.`);
				}
				return;
			case "not_layout":
				setNote(t`That doesn't look like a layout command.`);
				return;
			case "unsure":
				setNote(t`Not sure what you mean. Name what to open or close.`);
				return;
			case "ambiguous": {
				const titles = reply.titles.join(", ");
				setNote(t`More than one tab fits: ${titles}. Which one?`);
				return;
			}
			case "no_key":
			case "bad_key":
				await utils.jev.hasKey.invalidate();
				setText("");
				setNote(
					reply.status === "bad_key"
						? t`TypeSafe rejected the key. Enter it again.`
						: null,
				);
				return;
			case "failed":
				setNote(t`Couldn't reach Jev. Try again.`);
				return;
		}
	};

	const onSubmit = (event: FormEvent) => {
		event.preventDefault();
		if (!text.trim() || isBusy || hasKey.data === undefined) return;
		void (needsKey ? saveKey() : runCommand());
	};

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogContent
				showCloseButton={false}
				className="!max-w-[560px] sm:!max-w-[560px] translate-y-0 gap-0 rounded-xl p-3"
				style={{ top: "max(16px, 22%)" }}
			>
				<DialogHeader className="sr-only">
					<DialogTitle>
						<Trans>Ask Jev</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>Type what to open or close in this workspace.</Trans>
					</DialogDescription>
				</DialogHeader>
				<form onSubmit={onSubmit} className="flex items-center gap-2">
					<Input
						autoFocus
						type={needsKey ? "password" : "text"}
						value={text}
						onChange={(event) => setText(event.target.value)}
						disabled={isBusy}
						placeholder={
							needsKey
								? t`Paste your TypeSafe API key`
								: t`Open changes, new terminal, close this…`
						}
						aria-label={needsKey ? t`TypeSafe API key` : t`Command for Jev`}
					/>
					{needsKey && (
						<Button type="submit" size="sm" disabled={isBusy || !text.trim()}>
							<Trans>Save</Trans>
						</Button>
					)}
				</form>
				{needsKey && (
					<p className="px-1 pt-2 text-xs text-muted-foreground">
						<Trans>
							Jev runs on TypeSafe and needs your own key. It is stored
							encrypted on this computer.
						</Trans>{" "}
						<button
							type="button"
							className="text-link underline-offset-2 hover:underline"
							onClick={() => openUrl.mutate(TYPESAFE_URL)}
						>
							<Trans>Get a key</Trans>
						</button>
					</p>
				)}
				{note && (
					<p className="px-1 pt-2 text-xs text-muted-foreground">{note}</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
