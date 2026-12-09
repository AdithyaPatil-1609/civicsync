"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { cloneGraph } from "@/lib/graphUtils";
import { cityGraph } from "@/data/cityGraph";
import { MODES } from "@/app/constants/modes";
import { buildTheme } from "@/lib/theme";
import { useAlerts } from "@/app/hooks/useAlerts";
import { useRouting } from "@/app/hooks/useRouting";
import { useEnergyMode } from "@/app/hooks/useEnergyMode";
import { useWaterMode } from "@/app/hooks/useWaterMode";
import { useDisasterMode } from "@/app/hooks/useDisasterMode";
import { useToast } from "@/components/Toast";

export const SharedStateContext = createContext(null);
export const useSharedState = () => useContext(SharedStateContext);

export function SharedStateProvider({ children }) {
  const pathname = usePathname();
  const router = useRouter();

  const page = pathname.replace("/", "") || "overview";
  const mode = ["traffic", "energy", "water", "disaster"].includes(page) ? page : "traffic";
  const currentMode = MODES.find((m) => m.id === mode) ?? MODES[0];
  const accent = currentMode.accent;

  const [dark, setDark] = useState(false);
  const [graph, setGraph] = useState(() => cloneGraph(cityGraph));
  const [time, setTime] = useState("");
  const theme = useMemo(() => buildTheme(dark), [dark]);
  const { toasts, toast, dismiss } = useToast();

  // ── Core shared hooks ──────────────────────────────────────────────────────
  const { alerts, addAlert, clearModeAlerts } = useAlerts(graph, mode);
  const routing = useRouting(graph, currentMode);

  // ── Domain slices ──────────────────────────────────────────────────────────
  const energy = useEnergyMode({
    mode,
    setGraph,
    clearPath: routing.clearPath,
    addAlert,
    clearModeAlerts,
  });

  const water = useWaterMode({
    mode,
    addAlert,
    clearModeAlerts,
  });

  const disaster = useDisasterMode({
    setGraph,
    clearPath: routing.clearPath,
    addAlert,
    clearModeAlerts,
    toast,
  });

  // ── Global UI effects ──────────────────────────────────────────────────────
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&family=DM+Mono:wght@400;500&display=swap";
    document.head.appendChild(link);
    return () => document.head.removeChild(link);
  }, []);

  useEffect(() => {
    const tick = () => setTime(new Date().toLocaleTimeString("en-GB"));
    tick();
    const timerId = setInterval(tick, 1000);
    return () => clearInterval(timerId);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      setGraph((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => ({
          ...n,
          load: Math.min(100, Math.max(10, n.load + (Math.random() * 10 - 5))),
        })),
      }));
    }, 3000);
    return () => clearInterval(intervalId);
  }, []);

  const switchMode = useCallback((newMode) => {
    if (!["traffic", "energy", "water", "disaster"].includes(newMode)) return;
    routing.clearPath();
    router.push(`/${newMode}`);
  }, [router, routing]);

  const setPage = useCallback((nextPage) => {
    router.push(`/${nextPage}`);
  }, [router]);

  // ── Derived values ─────────────────────────────────────────────────────────
  const blockedCount  = graph.nodes.filter((n) => n.isBlocked).length;
  const avgLoad       = Math.round(
    graph.nodes.reduce((s, n) => s + (n.load ?? 0), 0) / (graph.nodes.length || 1)
  );
  const criticalCount = graph.nodes.filter((n) => n.load > 80).length;
  const activeEdges = graph.edges.filter((e) => !e.isBlocked).length;

  // ── Live health data — defined after all hooks ─────────────────────────────
  const healthData = [
    { label: "Traffic",  val: avgLoad,                          color: "#3B6D11" },
    { label: "Energy",   val: energy.avgStationLoad ?? avgLoad, color: "#BA7517" },
    { label: "Water",    val: water.avgPressure ?? 72,          color: "#38bdf8" },
    { label: "Disaster", val: disaster.avgRisk ?? 20,           color: "#E24B4A" },
  ];

  const value = {
    // mode
    mode,
    setMode: switchMode,
    currentMode,
    accent,
    page,
    setPage,

    // graph
    graph, setGraph,

    // theme
    theme,
    darkMode: dark,
    dark,
    setDark,
    toggleDark: () => setDark((d) => !d),
    time,

    // alerts
    alerts,
    addAlert,
    clearModeAlerts,
    criticalCount,

    // derived
    avgLoad,
    blockedCount,
    activeEdges,
    healthData,

    // slices
    routing,
    energy,
    water,
    disaster,

    // notifications
    toasts,
    toast,
    dismiss,
  };

  return (
    <SharedStateContext.Provider value={value}>
      {children}
    </SharedStateContext.Provider>
  );
}
