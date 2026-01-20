import { useEffect, useMemo, useRef, useState } from "react";
import { loadGoogleMaps } from "../utils/googleMaps";

type TournamentLocationMapProps = {
  location: string;
  lat?: number | null;
  lng?: number | null;
  className?: string;
  ratio?: number;
};

type LoadState =
  | { status: "idle" | "loading" }
  | { status: "ready" }
  | { status: "error"; message: string };

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function TournamentLocationMap({
  location,
  lat,
  lng,
  className,
  ratio = 4 / 3,
}: TournamentLocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);

  const [state, setState] = useState<LoadState>({ status: "idle" });
  const [renderMode, setRenderMode] = useState<"js" | "embed">("js");

  const explicitCoords = useMemo(() => {
    const normalizedLat = toFiniteNumber(lat);
    const normalizedLng = toFiniteNumber(lng);
    if (normalizedLat === null || normalizedLng === null) return null;
    return { lat: normalizedLat, lng: normalizedLng };
  }, [lat, lng]);

  useEffect(() => {
    if (renderMode !== "js") return;

    let cancelled = false;

    function handleAuthFailure() {
      if (cancelled) return;
      setRenderMode("embed");
      setState({
        status: "error",
        message:
          "Google Maps JS API authentication failed (key restrictions/billing/API enablement). Showing an embedded map instead.",
      });
    }

    window.addEventListener(
      "tournamentsApp:googleMapsAuthFailure",
      handleAuthFailure,
    );

    let readyTimeout: number | null = null;
    let fallbackTimeout: number | null = null;
    let tilesTimeout: number | null = null;

    async function init() {
      if (!containerRef.current) return;

      setState({ status: "loading" });

      try {
        await loadGoogleMaps();

        if (cancelled) return;

        // Create map once.
        if (!mapRef.current) {
          mapRef.current = new google.maps.Map(containerRef.current, {
            center: { lat: 52.2297, lng: 21.0122 }, // Warsaw fallback
            zoom: 12,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: true,
          });
        }

        const map = mapRef.current;
        if (!map) throw new Error("Failed to initialize map");

        let coords: { lat: number; lng: number } | null = explicitCoords;

        // If no coordinates are stored, try geocoding the address.
        if (!coords && location?.trim()) {
          const geocoder = new google.maps.Geocoder();
          const result = await geocoder.geocode({ address: location });

          if (cancelled) return;

          const first = result.results?.[0];
          const loc = first?.geometry?.location;
          if (loc) {
            coords = { lat: loc.lat(), lng: loc.lng() };
          }
        }

        // If we still don't have coordinates (e.g. geocoder returned ZERO_RESULTS),
        // fall back to a simple iframe embed which can still show the place.
        if (!coords) {
          setRenderMode("embed");
          setState({
            status: "error",
            message:
              "Could not resolve that address via the Maps JS API. Showing an embedded map instead.",
          });
          return;
        }

        map.setCenter(coords);
        map.setZoom(explicitCoords ? 14 : 13);

        // If tiles never load (blocked domains, ad blockers, restricted key), fall back to iframe.
        tilesTimeout = window.setTimeout(() => {
          if (cancelled) return;
          setRenderMode("embed");
          setState({
            status: "error",
            message:
              "Map tiles did not load (blocked network or API restrictions). Showing an embedded map instead.",
          });
        }, 4000);

        google.maps.event.addListenerOnce(map, "tilesloaded", () => {
          if (tilesTimeout) {
            window.clearTimeout(tilesTimeout);
            tilesTimeout = null;
          }
          if (!cancelled) {
            setState({ status: "ready" });
          }
        });

        // If the container size changes during initial layout, Maps can render blank until a resize.
        requestAnimationFrame(() => {
          if (cancelled) return;
          google.maps.event.trigger(map, "resize");
          map.setCenter(coords!);
        });

        if (markerRef.current) {
          markerRef.current.setMap(null);
          markerRef.current = null;
        }

        // Classic marker is the most compatible option and does not require a Map ID.
        markerRef.current = new google.maps.Marker({
          map,
          position: coords,
        });

        // Still attempt a delayed resize/center in case layout finishes after mount.
        readyTimeout = window.setTimeout(() => {
          if (cancelled) return;
          google.maps.event.trigger(map, "resize");
          map.setCenter(coords!);
        }, 250);

        // If an extension blocks Maps assets, the JS API can load but the map never renders.
        // Detect that case and fall back to an iframe embed.
        fallbackTimeout = window.setTimeout(() => {
          if (cancelled) return;
          const root = containerRef.current;
          const rendered = !!root?.querySelector(".gm-style");
          if (!rendered) {
            setRenderMode("embed");
          }
        }, 1500);
      } catch (error) {
        if (cancelled) return;
        // If the JS API fails (key restrictions, blocked script, etc.) fall back.
        setRenderMode("embed");
        setState({
          status: "error",
          message:
            error instanceof Error ? error.message : "Failed to load map",
        });
      }
    }

    init();

    return () => {
      cancelled = true;
      window.removeEventListener(
        "tournamentsApp:googleMapsAuthFailure",
        handleAuthFailure,
      );
      if (readyTimeout) {
        window.clearTimeout(readyTimeout);
      }
      if (fallbackTimeout) {
        window.clearTimeout(fallbackTimeout);
      }
      if (tilesTimeout) {
        window.clearTimeout(tilesTimeout);
      }
    };
  }, [explicitCoords, location, renderMode]);

  if (renderMode === "embed") {
    const normalizedLat = toFiniteNumber(lat);
    const normalizedLng = toFiniteNumber(lng);
    const hasCoords = normalizedLat !== null && normalizedLng !== null;
    const query = hasCoords ? `${normalizedLat},${normalizedLng}` : location;
    const src = `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;

    const paddingBottom = `${100 / ratio}%`;

    return (
      <div className={className ?? "w-full"}>
        <div
          className="relative w-full overflow-hidden rounded-lg bg-gray-100"
          style={{ paddingBottom }}
        >
          <div className="absolute inset-0">
            {query?.trim() ? (
              <iframe
                title={location || "Map"}
                src={src}
                className="block h-full w-full border-0"
                width="100%"
                height="100%"
                loading="lazy"
                allow="fullscreen"
                allowFullScreen
                referrerPolicy="no-referrer-when-downgrade"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center px-4 text-center text-sm text-gray-600">
                Location not provided
              </div>
            )}

            <div className="pointer-events-none absolute left-2 top-2 z-10 rounded bg-white/90 px-2 py-1 text-xs text-gray-700 shadow">
              Embedded map
            </div>
          </div>
        </div>
      </div>
    );
  }

  const paddingBottom = `${100 / ratio}%`;

  return (
    <div className={className ?? "w-full"}>
      <div
        className="relative w-full overflow-hidden rounded-lg bg-gray-100"
        style={{ paddingBottom }}
      >
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" />

          {state.status !== "ready" && (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-100/80 px-4 text-center">
              {state.status === "error" ? (
                <div>
                  <p className="text-sm text-gray-700">{state.message}</p>
                  <p className="mt-1 text-xs text-gray-500">{location}</p>
                </div>
              ) : (
                <p className="text-sm text-gray-600">Loading map…</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
