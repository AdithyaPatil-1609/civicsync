"use client";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import Navbar from "@/components/Navbar";
import Drawer from "@/components/Drawer";
import { ToastContainer } from "@/components/Toast";
import { useSharedState } from "@/app/context/SharedStateContext";

export default function ClientLayout({ children }) {
  const pathname = usePathname();
  const state = useSharedState();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const isAuthPage = pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up");

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const handler = (event) => {
      if (!event.target.closest("#drawer") && !event.target.closest("#menu-btn")) {
        setDrawerOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [drawerOpen]);

  const healthData = useMemo(() => ([
    { label: "Traffic",  val: state.avgLoad,                                             color: "#639922" },
    { label: "Energy",   val: state.energy.failedStation ? 35 : state.energy.avgStationLoad, color: "#BA7517" },
    { label: "Water",    val: state.water.burstActive ? 40 : 80,                         color: "#185FA5" },
    { label: "Disaster", val: state.disaster.floodActive ? 25 : 85,                      color: "#A32D2D" },
  ]), [state.avgLoad, state.energy.failedStation, state.energy.avgStationLoad, state.water.burstActive, state.disaster.floodActive]);

  const { theme } = state;

  if (isAuthPage) {
    return (
      <div style={{
        background: "linear-gradient(135deg, #0a0f1a 0%, #0f1a0a 50%, #0a0f1a 100%)",
        color: theme.txt,
        minHeight: "100vh",
        fontFamily: theme.fontBody,
        margin: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}>
        {children}
      </div>
    );
  }

  return (
    <div style={{
      background: theme.bg,
      color: theme.txt,
      minHeight: "100vh",
      fontFamily: theme.fontBody,
      display: "flex",
      flexDirection: "column",
      margin: 0,
    }}>
      <Navbar
        theme={theme}
        page={state.page}
        setPage={state.setPage}
        mode={state.mode}
        setMode={state.setMode}
        dark={state.dark}
        setDark={state.setDark}
        time={state.time}
        alerts={state.alerts}
        drawerOpen={drawerOpen}
        setDrawerOpen={setDrawerOpen}
        notifOpen={notifOpen}
        setNotifOpen={setNotifOpen}
      />

      <div style={{ display: "flex", flex: 1, overflow: "hidden", position: "relative" }}>
        <Drawer
          theme={theme}
          open={drawerOpen}
          page={state.page}
          setPage={state.setPage}
          mode={state.mode}
          setMode={state.setMode}
          alerts={state.alerts}
          criticalCount={state.criticalCount}
          failedStation={state.energy.failedStation}
          burstActive={state.water.burstActive}
          floodActive={state.disaster.floodActive}
          healthData={healthData}
          onClose={() => setDrawerOpen(false)}
        />

        <main style={{
          flex: 1,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          overflow: "auto",
          minWidth: 0,
        }}>
          {children}
        </main>
      </div>

      <ToastContainer toasts={state.toasts} dismiss={state.dismiss} theme={theme} />
      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.25} }
        @keyframes skeleton-shimmer {
          0%   { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>
    </div>
  );
}
