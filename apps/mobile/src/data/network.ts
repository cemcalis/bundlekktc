import { onlineManager } from "@tanstack/react-query";
import { addNetworkStateListener, getNetworkStateAsync, useNetworkState } from "expo-network";
import { useSyncExternalStore } from "react";

/** Wire TanStack Query's online manager to the device connectivity state. Call once at startup. */
export function installNetworkListener(): () => void {
  const apply = (s: { isConnected?: boolean; isInternetReachable?: boolean }) =>
    onlineManager.setOnline(s.isConnected !== false && s.isInternetReachable !== false);
  getNetworkStateAsync()
    .then(apply)
    .catch(() => undefined);
  const sub = addNetworkStateListener(apply);
  return () => sub.remove();
}

/** Reactive online flag (shared with TanStack Query). */
export function useIsOnline(): boolean {
  return useSyncExternalStore(
    (l) => onlineManager.subscribe(l),
    () => onlineManager.isOnline(),
    () => true,
  );
}

export { useNetworkState };
