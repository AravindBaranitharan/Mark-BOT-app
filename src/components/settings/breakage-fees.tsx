"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SHOOT_STAGES, type ShootStageValue } from "@/lib/constants/shoot-stages";

type AmountsByStage = Record<ShootStageValue, string>;

function emptyAmounts(): AmountsByStage {
  return Object.fromEntries(SHOOT_STAGES.map((s) => [s.value, "0"])) as AmountsByStage;
}

export function BreakageFees({ onSaved }: { onSaved?: () => void } = {}) {
  const [amounts, setAmounts] = useState<AmountsByStage>(emptyAmounts);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/settings/breakage-fees");
        const data = await res.json();
        if (!cancelled && data.success) {
          const next = emptyAmounts();
          for (const fee of data.data.fees as { stage: ShootStageValue; amount: number }[]) {
            next[fee.stage] = String(fee.amount);
          }
          setAmounts(next);
        }
      } catch {
        if (!cancelled) toast.error("Failed to load breakage fees");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/breakage-fees", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fees: SHOOT_STAGES.map((s) => ({ stage: s.value, amount: Number(amounts[s.value]) || 0 })),
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Breakage fees updated");
        onSaved?.();
      } else {
        toast.error(data.error || "Failed to update breakage fees");
      }
    } catch {
      toast.error("Failed to update breakage fees");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  return (
    <div className="space-y-4 max-w-md">
      {SHOOT_STAGES.map((s) => (
        <div key={s.value} className="space-y-1.5">
          <Label htmlFor={`fee-${s.value}`} className="text-sm font-medium text-foreground">
            {s.label}
          </Label>
          <Input
            id={`fee-${s.value}`}
            type="number"
            min={0}
            step="0.01"
            value={amounts[s.value]}
            onChange={(e) => setAmounts((prev) => ({ ...prev, [s.value]: e.target.value }))}
            // A focused number input hijacks mouse-wheel scroll to step its value instead of
            // scrolling the surrounding panel — blur on wheel so scrolling just scrolls.
            onWheel={(e) => e.currentTarget.blur()}
            className="rounded-xl border-input h-10 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        </div>
      ))}
      <Button
        onClick={handleSave}
        disabled={saving}
        className="rounded-xl bg-[#163300] hover:bg-[#163300]/90 text-white h-10"
      >
        {saving ? "Saving…" : "Save Changes"}
      </Button>
    </div>
  );
}
