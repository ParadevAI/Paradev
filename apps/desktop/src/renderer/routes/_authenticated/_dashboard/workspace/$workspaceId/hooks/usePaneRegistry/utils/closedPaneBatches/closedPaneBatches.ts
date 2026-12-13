interface ClosedPaneBatch<TPane> {
	id: string;
	panes: TPane[];
}

export interface ClosedPaneBatchActions<TPane> {
	show: (batch: ClosedPaneBatch<TPane>) => void;
	hide: (id: string) => void;
	restore: (pane: TPane) => void;
	stop: (pane: TPane) => void;
}

export function createClosedPaneBatches<TPane>(
	actions: ClosedPaneBatchActions<TPane>,
	createId: () => string = () => crypto.randomUUID(),
) {
	let pending: ClosedPaneBatch<TPane> | null = null;

	const take = (id?: string) => {
		if (!pending || (id !== undefined && pending.id !== id)) return null;
		const batch = pending;
		pending = null;
		return batch;
	};

	return {
		add(pane: TPane) {
			const previous = take();
			if (previous) actions.hide(previous.id);
			pending = { id: createId(), panes: [...(previous?.panes ?? []), pane] };
			actions.show(pending);
		},
		undo(id: string) {
			const batch = take(id);
			if (!batch) return;
			actions.hide(batch.id);
			for (const pane of [...batch.panes].reverse()) actions.restore(pane);
		},
		expire(id: string) {
			const batch = take(id);
			if (!batch) return;
			for (const pane of batch.panes) actions.stop(pane);
		},
		flush() {
			const batch = take();
			if (!batch) return;
			actions.hide(batch.id);
			for (const pane of batch.panes) actions.stop(pane);
		},
	};
}
