export interface Notifications {
	/** False where the platform cannot take a push; the rest then does nothing. */
	supported: boolean;
	isAllowed(): Promise<boolean>;
	/** Shows the system prompt if it still can, and answers what is allowed after it. */
	askPermission(): Promise<boolean>;
	getToken(): Promise<string>;
	onTokenChange(listener: () => void): () => void;
	/** Hears each tapped notification's `data` once, the one that launched the app included. */
	onTap(listener: (data: unknown) => void): () => void;
	/** Decides from its `data` whether a push that lands while the app is open is shown. */
	setForegroundFilter(isShown: (data: unknown) => boolean): void;
	/** Stops the system from taking pushes for this app until the next `getToken`. */
	unregister(): Promise<void>;
}
