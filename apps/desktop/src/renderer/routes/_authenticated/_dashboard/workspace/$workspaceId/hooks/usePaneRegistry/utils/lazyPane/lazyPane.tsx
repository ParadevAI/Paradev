import { type ComponentType, lazy, Suspense } from "react";

export interface LazyPane<TProps> {
	(props: TProps): React.JSX.Element;
	preload: () => void;
}

export function lazyPane<TProps extends object>(
	load: () => Promise<ComponentType<TProps>>,
): LazyPane<TProps> {
	let pending: Promise<{ default: ComponentType<TProps> }> | undefined;
	const loadOnce = () => {
		pending ??= load().then(
			(component) => ({ default: component }),
			(error) => {
				pending = undefined;
				throw error;
			},
		);
		return pending;
	};
	const Pane = lazy(loadOnce) as unknown as ComponentType<TProps>;

	function LazyPaneBoundary(props: TProps) {
		return (
			<Suspense fallback={null}>
				<Pane {...props} />
			</Suspense>
		);
	}
	LazyPaneBoundary.preload = () => {
		loadOnce().catch(() => {});
	};
	return LazyPaneBoundary;
}
