"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Hotel,
  Redo2,
  RefreshCw,
  RotateCcw,
  Route,
  Truck,
  Undo2,
  Warehouse,
} from "lucide-react";
import CitySwitcher from "../city-switcher";
import BrandLogo from "../brand-logo";
import type { PlanMode, SaveState } from "./plan-types";

type PlanHeaderProps = {
  cities: { id: string; name: string }[];
  currentCityId: string;
  mode: PlanMode;
  onChangeMode: (mode: PlanMode) => void;
  onUndo: () => void;
  canUndo: boolean;
  onRedo: () => void;
  canRedo: boolean;
  saveState: SaveState;
  remoteUpdate: boolean;
  onRefresh: () => void;
  canResetPlan: boolean;
  onResetPlan: () => void;
};

export function PlanHeader({
  cities,
  currentCityId,
  mode,
  onChangeMode,
  onUndo,
  canUndo,
  onRedo,
  canRedo,
  saveState,
  remoteUpdate,
  onRefresh,
  canResetPlan,
  onResetPlan,
}: PlanHeaderProps) {
  const saveLabel =
    saveState === "saving"
      ? "Saving to cloud…"
      : saveState === "error"
        ? "Save failed"
        : remoteUpdate
          ? "New changes available"
          : "Saved to cloud";

  return (
    <header className="plan-topbar relative z-40 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-5 h-[76px] px-6 border-b border-line bg-[#ffffff]/95 backdrop-blur-md shrink-0 max-[1240px]:gap-4 max-[1240px]:px-5 max-[780px]:sticky max-[780px]:top-0 max-[780px]:grid-cols-[1fr_auto] max-[780px]:gap-3 max-[780px]:h-[60px] max-[780px]:px-4">
      {/* Brand logo */}
      <div className="flex min-w-0 items-center gap-3.5 justify-self-start">
      <Link
        className="inline-flex items-center gap-3 justify-self-start min-w-0 rounded-lg text-left group"
        href={`/${currentCityId}`}
        aria-label="Back to home"
      >
        <span
          className="grid flex-none w-11 h-11 place-items-center transition-all duration-150 group-hover:-translate-y-px"
          aria-hidden="true"
        >
          <BrandLogo className="h-[38px] w-[38px]" />
        </span>
        <span className="flex flex-col gap-px leading-tight">
          <span className="text-[19px] font-semibold tracking-tight text-ink">
            LinenGrass
          </span>
          <span className="text-faint text-[11px] font-semibold tracking-[0.14em] uppercase max-[760px]:hidden">
            Plan canvas
          </span>
        </span>
      </Link>
        <CitySwitcher cities={cities} currentCityId={currentCityId} />
      </div>

      {/* Plan Title & Mode Switcher */}
      <div className="flex flex-col items-center justify-self-center gap-0.5 min-w-0 text-center max-[1180px]:hidden">
        <div className="flex items-center gap-3">
          <h1 className="font-serif text-[29px] font-normal leading-none tracking-tight text-ink whitespace-nowrap max-[1220px]:text-[24px]">
            {mode === "plan" ? "Edit the day" : "Assign warehouses"}
          </h1>

          {/* Mode Switcher */}
          <div
            className="flex flex-none gap-0.5 p-1 border border-line rounded-[11px] bg-paper"
            role="group"
            aria-label="Editing mode"
          >
            <button
              type="button"
              className={`inline-flex items-center gap-2 h-[32px] px-3 rounded-[8px] text-[12px] font-bold tracking-wider whitespace-nowrap transition-colors ${
                mode === "plan"
                  ? "bg-ink text-cream shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
              onClick={() => onChangeMode("plan")}
              aria-pressed={mode === "plan"}
              title="Edit stops and routes"
            >
              <Route size={15} />
              Plan
            </button>
            <button
              type="button"
              className={`inline-flex items-center gap-2 h-[32px] px-3 rounded-[8px] text-[12px] font-bold tracking-wider whitespace-nowrap transition-colors ${
                mode === "warehouse"
                  ? "bg-ink text-cream shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
              onClick={() => onChangeMode("warehouse")}
              aria-pressed={mode === "warehouse"}
              title="Assign routes to warehouses"
            >
              <Warehouse size={15} />
              Warehouse
            </button>
          </div>
        </div>
      </div>

      {/* Topbar Actions */}
      <div className="flex items-center justify-self-end gap-3 min-w-0 max-[1240px]:gap-2">
        {/* Undo / Redo */}
        <div className="flex gap-px p-1 border border-line rounded-[11px] bg-paper">
          <button
            type="button"
            className="grid w-9 h-9 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-bone hover:text-ink disabled:opacity-30 disabled:pointer-events-none"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (⌘Z)"
            aria-label="Undo"
          >
            <Undo2 size={18} />
          </button>
          <button
            type="button"
            className="grid w-9 h-9 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-bone hover:text-ink disabled:opacity-30 disabled:pointer-events-none"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (⇧⌘Z)"
            aria-label="Redo"
          >
            <Redo2 size={18} />
          </button>
        </div>

        {/* Cloud Save State */}
        <span
          title={saveLabel}
          className={`inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap max-[1240px]:hidden ${
            saveState === "error" ? "text-danger" : "text-muted"
          }`}
        >
          {saveState === "saving" ? (
            <RefreshCw size={15} className="animate-spin text-[#3c7a55]" />
          ) : saveState === "error" ? (
            <AlertTriangle size={15} className="text-danger" />
          ) : (
            <Check size={15} className="text-[#3c7a55]" />
          )}
          <span className="max-[1480px]:hidden">{saveLabel}</span>
        </span>

        {/* Refresh */}
        <button
          type="button"
          className="grid w-9 h-9 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-bone hover:text-ink"
          onClick={onRefresh}
          title="Refresh from cloud"
          aria-label="Refresh from cloud"
        >
          <RefreshCw size={18} />
        </button>

        {/* Links */}
        <Link
          href={`/${currentCityId}/facilities`}
          title="Facilities"
          className="inline-flex items-center gap-2 h-[40px] px-3.5 max-[1220px]:px-3 rounded-[10px] border border-line-strong text-[13px] font-semibold text-ink-soft transition-colors hover:bg-bone max-[560px]:hidden"
        >
          <Warehouse size={16} />
          <span className="max-[1220px]:hidden">Facilities</span>
        </Link>
        <Link
          href={`/${currentCityId}/vehicles`}
          title="Vehicles"
          className="inline-flex items-center gap-2 h-[40px] px-3.5 max-[1220px]:px-3 rounded-[10px] border border-line-strong text-[13px] font-semibold text-ink-soft transition-colors hover:bg-bone max-[560px]:hidden"
        >
          <Truck size={16} />
          <span className="max-[1220px]:hidden">Vehicles</span>
        </Link>
        <Link
          href={`/${currentCityId}/hotels`}
          title="Hotels"
          className="inline-flex items-center gap-2 h-[40px] px-3.5 max-[1220px]:px-3 rounded-[10px] border border-line-strong text-[13px] font-semibold text-ink-soft transition-colors hover:bg-bone max-[560px]:hidden"
        >
          <Hotel size={16} />
          <span className="max-[1220px]:hidden">Hotels</span>
        </Link>

        {/* Reset button */}
        <button
          type="button"
          className="inline-flex items-center gap-2 h-[40px] px-3.5 max-[1220px]:px-3 rounded-[10px] border border-line-strong text-[13px] font-semibold text-ink-soft transition-colors hover:bg-bone disabled:opacity-45 disabled:pointer-events-none max-[560px]:hidden"
          onClick={onResetPlan}
          disabled={!canResetPlan}
          title={
            canResetPlan
              ? "Reset to the published Manual Dispatch Plan"
              : "Reset is only available for the Manual Dispatch Plan"
          }
        >
          <RotateCcw size={16} />
          <span className="max-[1220px]:hidden">Reset</span>
        </button>
      </div>
    </header>
  );
}

