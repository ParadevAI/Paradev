import { lazy, type ReactNode, Suspense, useEffect } from "react";
import { UpdateRequiredPage } from "renderer/components/UpdateRequiredPage";
import { env } from "renderer/env.renderer";
import { useDesktopNotices } from "renderer/hooks/useDesktopNotices";
import { BRAND_RENAME_NOTICE_ID } from "renderer/hooks/useDesktopNotices/utils/brandRenameNotice";
import { isCloudAnnouncement } from "renderer/hooks/useDesktopNotices/utils/cloudAnnouncementNotice";
import { useDesktopNoticePreviewStore } from "renderer/stores/desktop-notice-preview";
import { BrandRenameDialog } from "./components/BrandRenameDialog";
import { CloudAnnouncementDialog } from "./components/CloudAnnouncementDialog";

const NoticeDialog = lazy(() =>
	import("./components/NoticeDialog").then((module) => ({
		default: module.NoticeDialog,
	})),
);

/**
 * Server-driven version notices.
 * Blocking notices replace the app with the forced-update page; soft ones
 * render as a modal over it.
 */
export function DesktopNoticesGate({ children }: { children: ReactNode }) {
	const { current, dismiss } = useDesktopNotices();
	const preview = useDesktopNoticePreviewStore((s) => s.preview);
	const setPreview = useDesktopNoticePreviewStore((s) => s.setPreview);

	// Escape clears a dev preview — the only way out of a blocking preview,
	// which replaces the app (and the command palette) full-screen.
	useEffect(() => {
		if (env.NODE_ENV !== "development" || !preview) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setPreview(null);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [preview, setPreview]);

	if (current?.severity === "blocking") {
		return (
			<UpdateRequiredPage
				currentVersion={window.App.appVersion}
				minimumVersion={current.minVersion ?? undefined}
				message={current.body}
			/>
		);
	}

	let dialog: ReactNode = null;
	if (current) {
		const onDismiss = () => dismiss(current.id);
		if (current.id === BRAND_RENAME_NOTICE_ID) {
			dialog = <BrandRenameDialog onDismiss={onDismiss} />;
		} else if (isCloudAnnouncement(current)) {
			dialog = <CloudAnnouncementDialog onDismiss={onDismiss} />;
		} else {
			dialog = (
				<Suspense fallback={null}>
					<NoticeDialog notice={current} onDismiss={dismiss} />
				</Suspense>
			);
		}
	}

	return (
		<>
			{children}
			{dialog}
		</>
	);
}
