/** While `open`, the platform's way to go back calls `onClose` in place of leaving the screen. */
export type UseCloseOnBack = (open: boolean, onClose: () => void) => void;
