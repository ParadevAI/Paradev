import { useCallback, useEffect, useRef, useState } from "react";

/**
 * What a person types over a saved text, null while they do not. It is saved
 * once: when they leave the field, or when the field goes away before that.
 */
export function useTextDraft(save: (text: string) => void) {
	const [draft, setDraft] = useState<string | null>(null);
	const latest = useRef({ draft, save });
	latest.current.save = save;
	const change = useCallback((next: string | null) => {
		latest.current.draft = next;
		setDraft(next);
	}, []);
	const finish = useCallback(() => {
		const { draft, save } = latest.current;
		change(null);
		if (draft !== null) save(draft);
	}, [change]);
	useEffect(() => finish, [finish]);
	return { draft, change, finish };
}
