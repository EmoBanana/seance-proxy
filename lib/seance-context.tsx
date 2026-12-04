"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, createApi, type Api } from "./api";
import { usePoll } from "./use-poll";
import type { Mode, ModelView, StateView } from "./types";
import { STORAGE_KEY, defaultViewer, usableViewer, viewerOptions } from "./viewer";

export interface Seance {
  api: Api;
  /** The viewer in effect: the stored choice, or the server's default. */
  viewer: string | undefined;
  setViewer(id: string): void;
  mode: Mode | undefined;
  state: StateView | undefined;
  model: ModelView | undefined;
  owns(jack: string): boolean;
  /** A poll failed and no newer answer has arrived. */
  unreachable: boolean;
  refresh(): void;
}

const Ctx = createContext<Seance | null>(null);

export const useSeance = (): Seance => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSeance needs <SeanceProvider>");
  return c;
};

export function SeanceProvider({ children, fetchImpl }: { children: ReactNode; fetchImpl?: typeof fetch }) {
  const [stored, setStored] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const storedRef = useRef<string | null>(null);
  storedRef.current = stored;

  useEffect(() => {
    try {
      setStored(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      // storage can be blocked; the default viewer is used
    }
    setHydrated(true);
  }, []);

  const api = useMemo(() => createApi({ ...(fetchImpl ? { fetch: fetchImpl } : {}), getViewer: () => storedRef.current ?? undefined }), [fetchImpl]);

  const statePoll = usePoll((s) => api.state(s), { key: `state:${stored ?? "default"}`, enabled: hydrated });
  // The first state answer carries the sandbox room cookie. Every other poll waits for it, so a first visit opens one room.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (statePoll.data) setReady(true);
  }, [statePoll.data]);
  const modelPoll = usePoll((s) => api.model(s), { key: "model", everyMs: 10_000, enabled: hydrated && ready });

  // A stored Admin is not allowed in sandbox: fall back to the server's default.
  const err = statePoll.error;
  useEffect(() => {
    if (err instanceof ApiError && err.code === "ADMIN_NOT_AVAILABLE_IN_SANDBOX") {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
      setStored(null);
    }
  }, [err]);

  const state = statePoll.data;
  const setViewer = useCallback((id: string) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // ignore
    }
    setStored(id);
  }, []);

  const viewer = usableViewer(stored, state?.jacks, state?.mode) ?? (state ? defaultViewer(state.viewer, viewerOptions(state.jacks, state.mode)) : undefined);
  const owned = state?.owns;
  const value = useMemo<Seance>(
    () => ({
      api,
      viewer,
      setViewer,
      mode: state?.mode,
      state,
      model: modelPoll.data,
      owns: (jack) => !!owned?.includes(jack),
      unreachable: statePoll.error !== undefined && !(statePoll.error instanceof ApiError && statePoll.error.code === "ADMIN_NOT_AVAILABLE_IN_SANDBOX"),
      refresh: statePoll.refresh,
    }),
    [api, viewer, setViewer, state, modelPoll.data, owned, statePoll.error, statePoll.refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const TestSeanceProvider = Ctx.Provider;
