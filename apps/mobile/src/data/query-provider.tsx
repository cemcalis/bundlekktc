import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { type ReactNode, useEffect, useState } from "react";
import { APP_VERSION } from "@/lib/env";
import { KEYS } from "@/lib/storage";
import { isPermanentError } from "./api";
import { installNetworkListener } from "./network";

const DAY = 86_400_000;
/** Bump when a cached payload shape changes: it invalidates the persisted cache. */
const CACHE_SCHEMA = "1";

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 3 * DAY, // must be >= the persister maxAge
        // Serve cached data while offline instead of pausing the UI; refetch when reachable.
        networkMode: "offlineFirst",
        retry: (count, err) => count < 2 && !isPermanentError(err),
        refetchOnReconnect: true,
      },
      mutations: { networkMode: "offlineFirst" },
    },
  });
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  const [persister] = useState(() =>
    createAsyncStoragePersister({ storage: AsyncStorage, key: KEYS.queryCache, throttleTime: 1500 }),
  );
  useEffect(() => installNetworkListener(), []);
  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: 3 * DAY,
        buster: `${APP_VERSION}+${CACHE_SCHEMA}`,
        dehydrateOptions: {
          // Only successful, shareable reads. Device-private lists are rebuilt from the server.
          shouldDehydrateQuery: (q) =>
            q.state.status === "success" && q.meta?.persist !== false && q.queryKey[0] !== "device",
        },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
