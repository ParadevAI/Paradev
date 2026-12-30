import { useEffect } from "react";
import { BackHandler } from "react-native";
import type { UseCloseOnBack } from "./useCloseOnBack.types";

export const useCloseOnBack: UseCloseOnBack = (open, onClose) => {
	useEffect(() => {
		if (!open) return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				onClose();
				return true;
			},
		);
		return () => subscription.remove();
	}, [open, onClose]);
};
