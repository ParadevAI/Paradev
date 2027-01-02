import type { FolderLinkAction } from "./folderPolicy";

/**
 * Folder paths in agent output (terminal, chat) reveal on a plain click,
 * unless the user bound plain click to another action.
 */
export const FOLDER_LINK_PLAIN_DEFAULT: FolderLinkAction = "reveal";
