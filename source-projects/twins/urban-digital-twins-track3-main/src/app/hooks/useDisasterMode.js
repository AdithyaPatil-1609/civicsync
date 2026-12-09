"use client";
import { useState } from "react";
import { triggerFlood } from "@/modes/disaster";
import { cityGraph } from "@/data/cityGraph";
import { cloneGraph } from "@/lib/graphUtils";

/**
 * Manages Disaster-mode state: flood simulation and reset.
 *
 * @param {Function} setGraph         - setter for the shared graph state
 * @param {Function} clearPath        - clears current routing path
 * @param {Function} addAlert         - adds an entry to the alert log
 * @param {Function} clearModeAlerts  - removes alerts for a given mode
 * @param {Function} toast            - optional user notification helper
 */
export function useDisasterMode({ setGraph, clearPath, addAlert, clearModeAlerts, toast }) {
  const [floodActive, setFloodActive] = useState(false);

  const handleTriggerFlood = async () => {
    const allIds = cityGraph.nodes.map((n) => n.id);
    const zones  = [...allIds]
      .sort(() => Math.random() - 0.5)
      .slice(0, Math.floor(Math.random() * 3) + 2);

    setFloodActive(true);
    setGraph((prev) => triggerFlood(prev, zones));
    clearPath();

    addAlert({
      id:    "flood",
      label: `Flood — zones ${zones.join(", ")}`,
      load:  100,
      mode:  "disaster",
      time:  new Date().toLocaleTimeString(),
    });

    try {
      await fetch("/api/incidents", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode:        "disaster",
          zone:        `Zones ${zones.join(", ")}`,
          severity:    "CRITICAL",
          load:        100,
          description: `Flood triggered — zones ${zones.join(", ")} blocked`,
        }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error ?? `Incident API returned ${response.status}`);
      }
    } catch (err) {
      console.error("Failed to log incident:", err);
      toast?.({ type: "error", message: "Flood incident could not be logged." });
    }
  };

  const handleResetFlood = async () => {
    setFloodActive(false);
    setGraph(cloneGraph(cityGraph));
    clearPath();
    clearModeAlerts("disaster");

    try {
      const response = await fetch("/api/incidents", { method: "DELETE" });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error ?? `Incident API returned ${response.status}`);
      }
    } catch (err) {
      console.error("Failed to clear incidents:", err);
      toast?.({ type: "error", message: "Incident log could not be cleared." });
    }
  };

  return { floodActive, handleTriggerFlood, handleResetFlood };
}
