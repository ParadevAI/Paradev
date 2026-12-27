export const PANEL_WIDTH_PX = 320;
export const PANEL_EDGE_GAP_PX = 12;
export const PANEL_CONTENT_GAP_PX = 8;
export const PANEL_TOP_GAP_PX = 8;
export const CENTERED_CONTENT_WIDTH_PX = 816;
export const PANEL_MAX_HEIGHT_PX = 480;
export const PANEL_EXIT_MS = 150;
// tw-animate's `animate-in` also animates `filter`, which keeps it off the
// compositor; a plain opacity transition stays on it.
export const VIEW_ENTER_CLASSNAME =
	"transition-opacity duration-[240ms] ease-[cubic-bezier(0.23,1,0.32,1)] starting:opacity-0 motion-reduce:transition-none";
