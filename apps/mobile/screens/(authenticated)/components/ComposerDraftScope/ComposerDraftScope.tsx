import { Fragment, type ReactNode } from "react";
import { useComposerDraftsStore } from "@/screens/(authenticated)/stores/composerDraftsStore";

/**
 * A composer reads its draft only when it mounts, so this mounts it after the
 * saved drafts are loaded, and mounts a new one for each draft key.
 */
export function ComposerDraftScope({
	draftKey,
	children,
}: {
	draftKey: string;
	children: ReactNode;
}) {
	const hasHydrated = useComposerDraftsStore((state) => state.hasHydrated);
	return hasHydrated ? <Fragment key={draftKey}>{children}</Fragment> : null;
}
