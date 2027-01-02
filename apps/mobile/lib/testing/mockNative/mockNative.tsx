import { mock } from "bun:test";
import { createContext, type ReactNode, useContext } from "react";

interface NativeProps {
	children?: ReactNode;
	accessibilityLabel?: string;
	disabled?: boolean;
	onPress?: () => void;
}

export const alerts: string[][] = [];

const Box = ({ children }: NativeProps) => <div>{children}</div>;
const Nothing = () => null;

interface PluralProps {
	value: number;
	one: string;
	other: string;
}

const Plural = ({ value, one, other }: PluralProps) =>
	(value === 1 ? one : other).replace("#", String(value));

interface CollapsibleProps extends NativeProps {
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}

const CollapsibleOpen = createContext({ open: false, toggle: () => {} });

const collapsible = {
	Root: ({ children, open = false, onOpenChange }: CollapsibleProps) => (
		<CollapsibleOpen.Provider
			value={{ open, toggle: () => onOpenChange?.(!open) }}
		>
			{children}
		</CollapsibleOpen.Provider>
	),
	Trigger: ({ children, disabled }: NativeProps) => (
		<button
			type="button"
			disabled={disabled}
			onClick={useContext(CollapsibleOpen).toggle}
		>
			{children}
		</button>
	),
	Content: ({ children }: NativeProps) =>
		useContext(CollapsibleOpen).open ? <div>{children}</div> : null,
};

const animation = { duration: () => animation };

const reanimated = {
	default: { Text: Box, View: Box },
	FadeIn: animation,
	FadeOut: animation,
	cancelAnimation: () => {},
	useAnimatedStyle: () => ({}),
	useDerivedValue: () => ({ value: 0 }),
	useSharedValue: (value: unknown) => ({ value }),
	withDecay: () => 0,
	withRepeat: (value: unknown) => value,
	withTiming: (value: unknown) => value,
};

const SCREEN = { width: 402, height: 874 };

function List<T>({
	data,
	keyExtractor,
	renderItem,
	ListHeaderComponent,
	ListEmptyComponent,
	ListFooterComponent,
}: {
	data: readonly T[];
	keyExtractor: (item: T) => string;
	renderItem: (row: { item: T }) => ReactNode;
	ListHeaderComponent?: ReactNode;
	ListEmptyComponent?: ReactNode;
	ListFooterComponent?: ReactNode;
}) {
	return (
		<div>
			{ListHeaderComponent}
			{data.length === 0 ? ListEmptyComponent : null}
			{data.map((item) => (
				<div key={keyExtractor(item)}>{renderItem({ item })}</div>
			))}
			{ListFooterComponent}
		</div>
	);
}

const reactNative = {
	ActivityIndicator: () => <div role="progressbar" />,
	Alert: {
		alert: (...args: unknown[]) =>
			alerts.push(args.filter((arg) => typeof arg === "string")),
	},
	AppState: { addEventListener: () => ({ remove: () => {} }) },
	Dimensions: { get: () => SCREEN },
	FlatList: List,
	Keyboard: {
		addListener: () => ({ remove: () => {} }),
		metrics: () => undefined,
	},
	Linking: { openURL: async () => true },
	PanResponder: { create: () => ({ panHandlers: {} }) },
	Platform: {
		OS: "ios",
		select: (choices: Record<string, unknown>) =>
			choices.ios ?? choices.native ?? choices.default,
	},
	Pressable: ({
		children,
		accessibilityLabel,
		disabled,
		onPress,
	}: NativeProps) => (
		<button
			type="button"
			aria-label={accessibilityLabel}
			disabled={disabled}
			onClick={onPress}
		>
			{children}
		</button>
	),
	RefreshControl: Nothing,
	ScrollView: Box,
	Share: { share: async () => {} },
	StyleSheet: { create: (styles: unknown) => styles },
	Text: ({ children }: NativeProps) => <span>{children}</span>,
	TextInput: Nothing,
	View: Box,
	findNodeHandle: () => null,
	useWindowDimensions: () => SCREEN,
};

const HeaderToolbar = Object.assign(() => null, {
	Button: Nothing,
	Menu: Nothing,
	MenuAction: Nothing,
});
const routeParams = () => ({ slug: "retention-review" });

const text = ({ message }: { message: string }) => message;

/** Stands in for the native modules that bun cannot load, so a screen renders into the DOM of `registerDom`. */
export function mockNative(modules: Record<string, object> = {}): void {
	alerts.length = 0;
	const leaves: Record<string, object> = {
		"react-native": reactNative,
		"@lingui/react/macro": {
			Plural,
			Trans: ({ children }: NativeProps) => children,
			useLingui: () => ({ t: text }),
		},
		"@/lib/navigation": { contentScrollsUnderHeader: true, HeaderToolbar },
		"@rn-primitives/collapsible": collapsible,
		"@rn-primitives/slot": { Slot: Box },
		"@shopify/flash-list": { FlashList: List },
		"expo-clipboard": { setStringAsync: async () => true },
		"expo-haptics": {
			ImpactFeedbackStyle: {},
			impactAsync: async () => {},
		},
		"expo-image": { Image: Nothing },
		"expo-network": {
			addNetworkStateListener: () => {},
			getNetworkStateAsync: async () => ({}),
		},
		"expo-router": {
			useFocusEffect: () => {},
			useGlobalSearchParams: routeParams,
			useLocalSearchParams: routeParams,
			useRouter: () => ({ back: () => {}, push: () => {} }),
		},
		"expo-router/react-navigation": {
			DarkTheme: { colors: {} },
			DefaultTheme: { colors: {} },
			useHeaderHeight: () => 0,
		},
		"expo-web-browser": { openBrowserAsync: async () => ({ type: "cancel" }) },
		"react-native-reanimated": reanimated,
		"react-native-svg": { default: Nothing },
		uniwind: {
			useUniwind: () => ({ theme: "dark" }),
			withUniwind: () => Nothing,
		},
		...modules,
	};
	for (const [name, exports] of Object.entries(leaves)) {
		mock.module(name, () => exports);
	}
}
