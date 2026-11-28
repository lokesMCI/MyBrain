import { useEffect, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, getBackendRevision, initializeBackend } from "./api";

/** Data lives in the browser (mock store) or a remote API, so queries run client-side. */
export function useApi<T>(key: unknown[], fn: () => Promise<T>) {
  const revision = useSyncExternalStore(api.onChange, getBackendRevision, () => 0);
  return useQuery({ queryKey: [...key, revision], queryFn: fn, staleTime: 0, retry: false });
}

/** Refetch every screen whenever the data layer reports a change. */
export function useApiSync() {
  const qc = useQueryClient();
  useEffect(() => {
    let revision = getBackendRevision();
    const stop = api.onChange(() => {
      const next = getBackendRevision();
      if (revision !== next) { revision = next; qc.clear(); }
      else void qc.invalidateQueries();
    });
    void initializeBackend();
    return stop;
  }, [qc]);
}
