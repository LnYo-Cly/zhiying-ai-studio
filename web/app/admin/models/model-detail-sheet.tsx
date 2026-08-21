"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, LoaderCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  listModelCapabilities,
  listModelRoutes,
  saveModelCapability,
  saveModelRoute,
  type ModelCapabilityRow,
  type ModelRouteRow,
  type ModelRow,
} from "@/lib/zhiying/admin/model-catalog";

type Props = {
  model: ModelRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ModelDetailSheet({ model, open, onOpenChange }: Props) {
  const [routes, setRoutes] = useState<ModelRouteRow[] | null>(null);
  const [caps, setCaps] = useState<ModelCapabilityRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (modelId: string) => {
    setLoading(true);
    setError(null);
    try {
      const [r, c] = await Promise.all([listModelRoutes(modelId), listModelCapabilities(modelId)]);
      setRoutes(r);
      setCaps(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载路由/能力失败");
      setRoutes([]);
      setCaps([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && model) void load(model.id);
    if (!open) {
      setRoutes(null);
      setCaps(null);
      setError(null);
    }
  }, [open, model, load]);

  async function toggleRoute(row: ModelRouteRow) {
    setBusyId(row.routeId);
    setError(null);
    try {
      const saved = await saveModelRoute({
        routeId: row.routeId,
        modelId: row.modelId,
        providerInstanceId: row.providerInstanceId,
        credentialId: row.credentialId,
        modality: row.modality,
        operation: row.operation,
        priority: row.priority,
        enabled: !row.enabled,
        metadataJson: row.metadataJson,
      });
      setRoutes((list) => (list ? list.map((item) => (item.routeId === saved.routeId ? saved : item)) : list));
    } catch (err) {
      setError(err instanceof Error ? err.message : "切换路由失败");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleCap(row: ModelCapabilityRow) {
    setBusyId(row.capabilityId);
    setError(null);
    try {
      const saved = await saveModelCapability({
        capabilityId: row.capabilityId,
        modelId: row.modelId,
        operation: row.operation,
        referenceSlot: row.referenceSlot,
        generationType: row.generationType,
        parameterSchema: row.parameterSchema,
        enabled: !row.enabled,
      });
      setCaps((list) =>
        list ? list.map((item) => (item.capabilityId === saved.capabilityId ? saved : item)) : list,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "切换能力失败");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="truncate">{model?.displayName ?? "模型"}</SheetTitle>
          <SheetDescription className="font-mono text-[11px]">{model?.id}</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 overflow-auto px-4 pb-6">
          {error ? (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span className="flex-1">{error}</span>
              {model ? (
                <Button variant="outline" size="xs" onClick={() => void load(model.id)}>重试</Button>
              ) : null}
            </div>
          ) : null}
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" /> 加载中…
            </div>
          ) : (
            <Tabs defaultValue="routes">
              <TabsList className="h-8">
                <TabsTrigger value="routes" className="text-xs">路由 ({routes?.length ?? 0})</TabsTrigger>
                <TabsTrigger value="caps" className="text-xs">能力 ({caps?.length ?? 0})</TabsTrigger>
              </TabsList>
              <TabsContent value="routes" className="mt-3 space-y-2">
                {(routes ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">暂无路由。</p>
                ) : (
                  routes!.map((row) => (
                    <div key={row.routeId} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[11px]">{row.routeId}</div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {row.operation} · {row.modality} · p{row.priority} · {row.providerInstanceId}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        variant={row.enabled ? "secondary" : "outline"}
                        disabled={busyId === row.routeId}
                        onClick={() => void toggleRoute(row)}
                      >
                        {busyId === row.routeId ? <LoaderCircle className="size-3 animate-spin" /> : null}
                        {row.enabled ? "启用" : "停用"}
                      </Button>
                    </div>
                  ))
                )}
              </TabsContent>
              <TabsContent value="caps" className="mt-3 space-y-2">
                {(caps ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">暂无能力配置。</p>
                ) : (
                  caps!.map((row) => (
                    <div key={row.capabilityId} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[11px]">{row.capabilityId}</div>
                        <div className="mt-0.5 flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                          <span>{row.operation}</span>
                          {row.referenceSlot ? <Badge variant="outline" className="text-[11px]">{row.referenceSlot}</Badge> : null}
                          {row.generationType ? <Badge variant="outline" className="text-[11px]">{row.generationType}</Badge> : null}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        variant={row.enabled ? "secondary" : "outline"}
                        disabled={busyId === row.capabilityId}
                        onClick={() => void toggleCap(row)}
                      >
                        {busyId === row.capabilityId ? <LoaderCircle className="size-3 animate-spin" /> : null}
                        {row.enabled ? "启用" : "停用"}
                      </Button>
                    </div>
                  ))
                )}
              </TabsContent>
            </Tabs>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
