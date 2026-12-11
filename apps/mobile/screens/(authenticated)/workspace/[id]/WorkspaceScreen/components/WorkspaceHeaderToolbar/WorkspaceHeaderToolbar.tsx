import { useLingui } from "@lingui/react/macro";
import { memo, type RefObject } from "react";
import { agentIconSource } from "@/lib/agent-icons";
import { HeaderToolbar } from "@/lib/navigation";
import { useAttentionLabel } from "@/screens/(authenticated)/(home)/home/hooks/useAttentionLabel";
import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";

export interface WorkspaceHeaderActions {
	pickTerminal: (terminalId: string) => void;
	newSession: () => void;
	manageSessions: () => void;
	renameSession: (terminalId: string) => void;
	copySessionId: (terminalId: string) => void;
	closeSession: (terminalId: string) => void;
	details: () => void;
	renameWorkspace: () => void;
	togglePin: () => void;
	markUnread: () => void;
	copyLink: () => void;
	copyId: () => void;
	share: () => void;
	deleteWorkspace: () => void;
}

interface WorkspaceHeaderToolbarProps {
	rows: readonly TerminalRowData[];
	activeTerminalId: string | null;
	badge: string | undefined;
	pinned: boolean;
	cloud: boolean;
	actions: RefObject<WorkspaceHeaderActions | null>;
}

/**
 * Memoized because Stack.Toolbar rebuilds the native header menu whenever its
 * children change, and an open iOS menu then drops the tap.
 */
export const WorkspaceHeaderToolbar = memo(function WorkspaceHeaderToolbar({
	rows,
	activeTerminalId,
	badge,
	pinned,
	cloud,
	actions,
}: WorkspaceHeaderToolbarProps) {
	const { t } = useLingui();
	const attentionLabel = useAttentionLabel();
	const activeRow = rows.find((row) => row.terminalId === activeTerminalId);
	return (
		<HeaderToolbar placement="right">
			<HeaderToolbar.Menu
				accessibilityLabel={t({ message: "Sessions" })}
				icon="sessions"
				badge={badge}
			>
				{rows.map((row) => (
					<HeaderToolbar.MenuAction
						key={row.terminalId}
						image={row.agentId ? agentIconSource(row.agentId) : undefined}
						icon={row.kind === "chat" ? undefined : "terminal"}
						isOn={row.terminalId === activeTerminalId}
						subtitle={row.attention ? attentionLabel(row.attention) : undefined}
						onPress={() => actions.current?.pickTerminal(row.terminalId)}
					>
						{row.title}
					</HeaderToolbar.MenuAction>
				))}
				<HeaderToolbar.MenuSection>
					<HeaderToolbar.MenuAction
						icon="add"
						onPress={() => actions.current?.newSession()}
					>
						{t({ message: "New session" })}
					</HeaderToolbar.MenuAction>
					<HeaderToolbar.MenuAction
						icon="sessions"
						onPress={() => actions.current?.manageSessions()}
					>
						{t({ message: "Manage sessions" })}
					</HeaderToolbar.MenuAction>
				</HeaderToolbar.MenuSection>
				{activeRow ? (
					<HeaderToolbar.MenuSection>
						{activeRow.kind === "chat" ? null : (
							<HeaderToolbar.MenuAction
								icon="rename"
								onPress={() =>
									actions.current?.renameSession(activeRow.terminalId)
								}
							>
								{t({ message: "Rename session" })}
							</HeaderToolbar.MenuAction>
						)}
						<HeaderToolbar.MenuAction
							icon="copy"
							onPress={() =>
								actions.current?.copySessionId(activeRow.terminalId)
							}
						>
							{t({ message: "Copy session ID" })}
						</HeaderToolbar.MenuAction>
						<HeaderToolbar.MenuAction
							icon="close"
							destructive
							onPress={() =>
								actions.current?.closeSession(activeRow.terminalId)
							}
						>
							{t({ message: "Close session" })}
						</HeaderToolbar.MenuAction>
					</HeaderToolbar.MenuSection>
				) : null}
			</HeaderToolbar.Menu>
			<HeaderToolbar.Menu
				icon="more"
				accessibilityLabel={t({ message: "Workspace actions" })}
			>
				<HeaderToolbar.MenuAction
					icon="info"
					onPress={() => actions.current?.details()}
				>
					{t({ message: "Workspace details" })}
				</HeaderToolbar.MenuAction>
				<HeaderToolbar.MenuAction
					icon="rename"
					onPress={() => actions.current?.renameWorkspace()}
				>
					{t({ message: "Rename" })}
				</HeaderToolbar.MenuAction>
				<HeaderToolbar.MenuAction
					icon={pinned ? "unpin" : "pin"}
					onPress={() => actions.current?.togglePin()}
				>
					{pinned ? t({ message: "Unpin" }) : t({ message: "Pin" })}
				</HeaderToolbar.MenuAction>
				<HeaderToolbar.MenuAction
					icon="markUnread"
					onPress={() => actions.current?.markUnread()}
				>
					{t({ message: "Mark as Unread" })}
				</HeaderToolbar.MenuAction>
				<HeaderToolbar.MenuSection>
					<HeaderToolbar.Submenu icon="copy" title={t({ message: "Copy" })}>
						<HeaderToolbar.MenuAction
							onPress={() => actions.current?.copyLink()}
						>
							{t({ message: "Copy link" })}
						</HeaderToolbar.MenuAction>
						<HeaderToolbar.MenuAction onPress={() => actions.current?.copyId()}>
							{t({ message: "Copy ID" })}
						</HeaderToolbar.MenuAction>
					</HeaderToolbar.Submenu>
					<HeaderToolbar.MenuAction
						icon="share"
						onPress={() => actions.current?.share()}
					>
						{t({ message: "Share" })}
					</HeaderToolbar.MenuAction>
				</HeaderToolbar.MenuSection>
				<HeaderToolbar.MenuSection>
					{cloud ? (
						<HeaderToolbar.MenuAction
							icon="archive"
							onPress={() => actions.current?.deleteWorkspace()}
						>
							{t({ message: "Archive workspace" })}
						</HeaderToolbar.MenuAction>
					) : (
						<HeaderToolbar.MenuAction
							icon="delete"
							destructive
							onPress={() => actions.current?.deleteWorkspace()}
						>
							{t({ message: "Delete workspace" })}
						</HeaderToolbar.MenuAction>
					)}
				</HeaderToolbar.MenuSection>
			</HeaderToolbar.Menu>
		</HeaderToolbar>
	);
});
