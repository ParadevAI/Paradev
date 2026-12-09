import { Trans } from "@lingui/react/macro";
import RFB from "@novnc/novnc";
import { Button } from "@superset/ui/button";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { HiOutlineCursorArrowRays } from "react-icons/hi2";
import { useWorkspaceHostUrl } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceWsToken } from "renderer/lib/host-service-auth";
import { onHostReconnect } from "renderer/routes/_authenticated/_dashboard/utils/onHostReconnect";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import { useTerminalTheme } from "renderer/stores/theme";
import { desktopRetryDelayMs } from "./utils/desktopRetryDelayMs";

type Status = "connecting" | "connected" | "unavailable" | "error";

interface DesktopPaneProps {
	/** The gate address of the sandbox's host-service, which serves the display. */
	desktopUrl: string | null;
}

function buildSocketUrl(desktopUrl: string): string {
	const url = new URL("/desktop/websockify", desktopUrl);
	url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
	const token = getHostServiceWsToken(desktopUrl);
	if (token) url.searchParams.set("token", token);
	return url.toString();
}

/**
 * The sandbox's display, view-only until the person takes control. An agent
 * may be driving the desktop; a stray click or keystroke from a pane that
 * merely has focus would land in its browser, so input is opt-in and
 * released explicitly.
 */
export function DesktopPane({ desktopUrl }: DesktopPaneProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const rfbRef = useRef<RFB | null>(null);
	const [status, setStatus] = useState<Status>("connecting");
	const [detail, setDetail] = useState<string | null>(null);
	const [controlling, setControlling] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const retries = useRef(0);
	const { workspace } = useWorkspace();
	const hostUrl = useWorkspaceHostUrl(workspace.id);
	// The display is letterboxed inside the pane; the terminal's background is
	// the surface every other pane in the workspace already sits on.
	const background = useTerminalTheme()?.background ?? "#151110";

	const retryNow = useEffectEvent(() => {
		if (desktopRetryDelayMs(status, true, 0) === null) return;
		retries.current = 0;
		setAttempt((count) => count + 1);
	});
	useEffect(() => {
		if (!hostUrl) return;
		const targets = [{ workspaceId: workspace.id, hostUrl }];
		return onHostReconnect(targets, getHostEventBus, retryNow);
	}, [hostUrl, workspace.id]);

	useEffect(() => {
		if (!hostUrl) return;
		const open =
			getHostEventBus(hostUrl).getConnectionStatus().state === "open";
		const delay = desktopRetryDelayMs(status, open, retries.current);
		if (delay === null) return;
		const timer = setTimeout(() => {
			retries.current += 1;
			setAttempt((count) => count + 1);
		}, delay);
		return () => clearTimeout(timer);
	}, [hostUrl, status]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` connects again
	useEffect(() => {
		const container = containerRef.current;
		if (!container || !desktopUrl) return;

		setStatus("connecting");
		setDetail(null);
		setControlling(false);

		let rfb: RFB | null = null;
		try {
			rfb = new RFB(container, buildSocketUrl(desktopUrl));
		} catch (error) {
			setStatus("error");
			setDetail(error instanceof Error ? error.message : String(error));
			return;
		}
		// The display stays 1920x1200 and is scaled to fit: Chrome and the
		// Electron desktop render at a real desktop size, and a resize would only
		// happen once someone took control anyway.
		rfb.scaleViewport = true;
		rfb.resizeSession = false;
		rfb.viewOnly = true;
		// Settable at runtime (noVNC paints it around the display) but absent
		// from the package's type declarations.
		(rfb as unknown as { background: string }).background = background;
		rfbRef.current = rfb;

		const onConnect = () => {
			retries.current = 0;
			setStatus("connected");
		};
		const onDisconnect = (event: CustomEvent<{ clean: boolean }>) => {
			// A clean close means websockify answered and the VNC server behind it
			// was not there: the ordinary case on a box whose desktop is still
			// coming up or never did.
			setStatus(event.detail.clean ? "unavailable" : "error");
		};
		rfb.addEventListener("connect", onConnect);
		rfb.addEventListener("disconnect", onDisconnect);

		return () => {
			rfb?.removeEventListener("connect", onConnect);
			rfb?.removeEventListener("disconnect", onDisconnect);
			rfbRef.current = null;
			try {
				rfb?.disconnect();
			} catch {}
		};
	}, [desktopUrl, background, attempt]);

	const setControl = (next: boolean) => {
		const rfb = rfbRef.current;
		if (!rfb) return;
		rfb.viewOnly = !next;
		if (next) rfb.focus();
		setControlling(next);
	};

	return (
		<div className="relative size-full" style={{ backgroundColor: background }}>
			<div ref={containerRef} className="size-full" />
			{status === "connected" && !controlling && (
				<div className="absolute inset-0 flex items-center justify-center">
					<Button
						size="sm"
						className="pointer-events-auto"
						onClick={() => setControl(true)}
					>
						<HiOutlineCursorArrowRays className="size-4" />
						<Trans>Take control</Trans>
					</Button>
				</div>
			)}
			{status === "connected" && controlling && (
				<Button
					size="sm"
					className="absolute top-2 right-2"
					onClick={() => setControl(false)}
				>
					<Trans>Release control</Trans>
				</Button>
			)}
			{status !== "connected" && (
				<div className="absolute inset-0 flex items-center justify-center bg-background/95">
					<div className="max-w-sm px-6 text-center text-sm text-muted-foreground">
						{status === "connecting" && (
							<Trans>Connecting to the desktop…</Trans>
						)}
						{status === "unavailable" && (
							<Trans>No desktop session is running in this sandbox.</Trans>
						)}
						{status === "error" && <Trans>Could not reach the desktop.</Trans>}
						{detail && <div className="mt-2 text-xs opacity-70">{detail}</div>}
					</div>
				</div>
			)}
		</div>
	);
}
