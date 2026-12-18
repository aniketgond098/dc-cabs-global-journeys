let mapModulesPromise: Promise<
  [typeof import("maplibre-gl"), typeof import("maplibre-gl/dist/maplibre-gl-worker.mjs?url")]
> | null = null;

export function loadBookingMapModules() {
  if (!mapModulesPromise) {
    mapModulesPromise = Promise.all([
      import("maplibre-gl"),
      import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"),
    ]).catch((error: unknown) => {
      mapModulesPromise = null;
      throw error;
    });
  }
  return mapModulesPromise;
}

export function preloadBookingRouteMap() {
  void loadBookingMapModules().catch(() => undefined);
}
