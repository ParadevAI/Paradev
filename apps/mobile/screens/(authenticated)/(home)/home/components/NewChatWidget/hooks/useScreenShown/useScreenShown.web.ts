import { useIsFocused } from "expo-router";
import type { UseScreenShown } from "./useScreenShown.types";

// The web stack sends no transition events.
export const useScreenShown: UseScreenShown = useIsFocused;
