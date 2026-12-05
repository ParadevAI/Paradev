// `sentryMinidumpIntegration` tags a crash with this name and has no fallback:
// an undefined name becomes `event.process: unknown`.
export function sentryRendererName(
	contents: Pick<Electron.WebContents, "session">,
	browserSession: Electron.Session,
): "browser-pane" | "renderer" {
	return contents.session === browserSession ? "browser-pane" : "renderer";
}
