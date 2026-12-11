import { createContext, type ReactNode, useContext } from "react";
import { useChromeInsets } from "./Toast";

/**
 * Bottom space a tab scene must leave for the floating tab bar (and mini-player). Zero outside tab
 * scenes, so shared lists/screens (Screen, StoryList) can read it unconditionally and stack screens
 * that cover the bar are unaffected. The tab layout provides it through `screenLayout`.
 */
const ClearanceCtx = createContext(0);
export const useTabClearance = () => useContext(ClearanceCtx);

export function TabSceneClearance({ children }: { children: ReactNode }) {
  const { bottom } = useChromeInsets();
  return <ClearanceCtx.Provider value={bottom}>{children}</ClearanceCtx.Provider>;
}
