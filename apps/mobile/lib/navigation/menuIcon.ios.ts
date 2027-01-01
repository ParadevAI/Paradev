import type { MenuIcon, MenuIconName, MenuIconSource } from "./menuIcon.types";

const SF_SYMBOL: Record<MenuIconName, MenuIconSource> = {
	add: "plus",
	archive: "archivebox",
	changes: "plus.forwardslash.minus",
	close: "xmark",
	collection: "square.stack",
	copy: "doc.on.doc",
	delete: "trash",
	info: "info.circle",
	markUnread: "bell.badge",
	openExternal: "arrow.up.right.square",
	openLink: "arrow.up.right",
	pin: "pin",
	private: "lock",
	rename: "pencil",
	sessions: "rectangle.stack",
	share: "square.and.arrow.up",
	team: "globe",
	terminal: "apple.terminal",
	unpin: "pin.slash",
};

export const menuIcon: MenuIcon = (name) => SF_SYMBOL[name];
