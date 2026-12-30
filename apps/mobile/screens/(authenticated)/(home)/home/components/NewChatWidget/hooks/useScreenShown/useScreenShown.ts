import { type NativeStackNavigationProp, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import type { UseScreenShown } from "./useScreenShown.types";

export const useScreenShown: UseScreenShown = () => {
	const navigation =
		useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
	// Not `isFocused()`: a sheet that closes over this screen sends no appear
	// event, so a mount under one would never turn true.
	const [shown, setShown] = useState(true);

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
