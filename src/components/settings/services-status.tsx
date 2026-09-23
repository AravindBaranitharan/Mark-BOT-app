"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle, XCircle, MinusCircle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type ServiceState = "online" | "offline" | "not_configured";

interface ServiceHealth {
  id: string;
  label: string;
  state: ServiceState;
  detail: string;
  latencyMs?: number;
}

const STATE_STYLES: Record<ServiceState, { text: string; label: string; Icon: typeof CheckCircle }> = {
  online: { text: "text-emerald-600", label: "Online", Icon: CheckCircle },
  offline: { text: "text-red-500", label: "Offline", Icon: XCircle },
  not_configured: { text: "text-muted-foreground", label: "Not configured", Icon: MinusCircle },
};

function ServiceRow({ service }: { service: ServiceHealth }) {
  const { text, label, Icon } = STATE_STYLES[service.state];
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-border last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{service.label}</p>
        <p className="text-xs text-muted-foreground break-words">{service.detail}</p>
      </div>
      <div className={`flex shrink-0 items-center gap-1.5 text-xs font-medium ${text}`}>
        <Icon className="w-4 h-4" />
        {label}
        {service.state === "online" && service.latencyMs !== undefined && (
          <span className="font-normal text-muted-foreground">· {service.latencyMs}ms</span>
        )}
      </div>
    </div>
  );
}

export function ServicesStatus() {
  const [services, setServices] = useState<ServiceHealth[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/system/services", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to check services");
      setServices(data.data.services);
      setCheckedAt(new Date(data.data.checkedAt));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to check services");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs text-muted-foreground">
          {checkedAt ? `Last checked ${checkedAt.toLocaleTimeString()}` : " "}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={load}
          disabled={loading}
          className="rounded-xl h-8"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1.5" />}
          Recheck
        </Button>
      </div>

      {error && <p className="text-sm text-red-500 py-3">{error}</p>}

      {services ? (
        <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
          {services.map((service) => (
            <ServiceRow key={service.id} service={service} />
          ))}
        </div>
      ) : (
        !error && (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Checking services…
          </div>
        )
      )}
    </div>
  );
}
