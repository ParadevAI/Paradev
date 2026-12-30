import { type NativeStackNavigationProp, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import type { UseScreenShown } from "./useScreenShown.types";

export const useScreenShown: UseScreenShown = () => {
	const navigation =
		useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
	const [shown, setShown] = useState(() => navigation.isFocused());

	useEffect(() => {
		const removeStart = navigation.addListener("transitionStart", () =>
			setShown(false),
		);
		const removeEnd = navigation.addListener("transitionEnd", (event) => {
			if (!event.data.closing) setShown(true);
		});
		return () => {
			removeStart();
			removeEnd();
		};
	}, [navigation]);

	return shown;
};
