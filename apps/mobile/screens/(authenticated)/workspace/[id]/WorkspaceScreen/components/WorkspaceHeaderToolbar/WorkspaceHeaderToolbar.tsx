import { useLingui } from "@lingui/react/macro";
import { memo, type RefObject } from "react";
import { agentIconSource } from "@/lib/agent-icons";
import { HeaderToolbar } from "@/lib/navigation";
import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import type { AgentConfigSummary } from "@/screens/(authenticated)/hooks/useHostAgentConfigs/utils/agentConfigSummary";
import type { NewSessionMenuItem } from "../../utils/newSessionMenuItems";
import { menuTitle } from "./utils/menuTitle";

export interface WorkspaceHeaderActions {
	pickTerminal: (terminalId: string) => void;
	newSession: () => void;
	resumeChat: () => void;
	launchSession: (config: AgentConfigSummary | null) => void;
	renameSession: (terminalId: string) => void;
	copySessionId: (terminalId: string) => void;
	closeSession: (terminalId: string) => void;
	details: () => void;
	filesChanged: () => void;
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
	newSessionItems: readonly NewSessionMenuItem[] | null;
	activeTerminalId: string | null;
	badge: string | undefined;
	pinned: boolean;
	cloud: boolean;
	canDelete: boolean;
	actions: RefObject<WorkspaceHeaderActions | null>;
}

/**
 * Memoized because Stack.Toolbar rebuilds the native header menu whenever its
 * children change, and an open iOS menu then drops the tap.
 */
export const WorkspaceHeaderToolbar = memo(function WorkspaceHeaderToolbar({
	rows,
	newSessionItems,
	activeTerminalId,
	badge,
	pinned,
	cloud,
	canDelete,
	actions,
}: WorkspaceHeaderToolbarProps) {
	const { t } = useLingui();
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
						onPress={() => actions.current?.pickTerminal(row.terminalId)}
					>
						{menuTitle(row.title)}
					</HeaderToolbar.MenuAction>
				))}
				<HeaderToolbar.MenuSection>
					{newSessionItems ? (
						<HeaderToolbar.Submenu
							icon="add"
							title={t({ message: "New session" })}
						>
							<HeaderToolbar.MenuSection>
								{newSessionItems.map((item) => (
									<HeaderToolbar.MenuAction
										key={item.config.id}
										image={agentIconSource(item.iconAgentId)}
										subtitle={item.subtitle}
										onPress={() => actions.current?.launchSession(item.config)}
									>
										{item.config.label}
									</HeaderToolbar.MenuAction>
								))}
								<HeaderToolbar.MenuAction
									icon="terminal"
									onPress={() => actions.current?.launchSession(null)}
								>
									{t({ message: "Shell" })}
								</HeaderToolbar.MenuAction>
							</HeaderToolbar.MenuSection>
							<HeaderToolbar.MenuSection>
								<HeaderToolbar.MenuAction
									icon="sessions"
									onPress={() => actions.current?.resumeChat()}
								>
									{t({ message: "Resume a chat" })}
								</HeaderToolbar.MenuAction>
							</HeaderToolbar.MenuSection>
						</HeaderToolbar.Submenu>
					) : (
						<HeaderToolbar.MenuAction
							icon="add"
							onPress={() => actions.current?.newSession()}
						>
							{t({ message: "New session" })}
						</HeaderToolbar.MenuAction>
					)}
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
						{activeRow.kind === "chat" ? null : (
							<HeaderToolbar.MenuAction
								icon="close"
								destructive
								onPress={() =>
									actions.current?.closeSession(activeRow.terminalId)
								}
							>
								{t({ message: "Close session" })}
							</HeaderToolbar.MenuAction>
						)}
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
					icon="changes"
					onPress={() => actions.current?.filesChanged()}
				>
					{t({ message: "Files changed" })}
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
				{canDelete && (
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
				)}
			</HeaderToolbar.Menu>
		</HeaderToolbar>
	);
});
