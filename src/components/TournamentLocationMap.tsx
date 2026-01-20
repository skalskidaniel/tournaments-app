import { useEffect, useMemo, useRef, useState } from "react";
import { loadGoogleMaps } from "../utils/googleMaps";

type TournamentLocationMapProps = {
  location: string;
  lat?: number | null;
  lng?: number | null;
  className?: string;
};

type LoadState =
  | { status: "idle" | "loading" }
  | { status: "ready" }
  | { status: "error"; message: string };

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function TournamentLocationMap({
  location,
  lat,
  lng,
  className,
}: TournamentLocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);

  const [state, setState] = useState<LoadState>({ status: "idle" });
  const [renderMode, setRenderMode] = useState<"js" | "embed">("js");

  const explicitCoords = useMemo(() => {
    if (isFiniteNumber(lat) && isFiniteNumber(lng)) {
      return { lat, lng };
    }
    return null;
  }, [lat, lng]);

  useEffect(() => {
    if (renderMode !== "js") return;

    let cancelled = false;

    let readyTimeout: number | null = null;
    let fallbackTimeout: number | null = null;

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

        if (!coords) {
          setState({
            status: "error",
            message:
              "Location coordinates unavailable. Add a more precise address (or save map coordinates).",
          });
          return;
        }

        map.setCenter(coords);
        map.setZoom(explicitCoords ? 14 : 13);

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

        // Consider the map ready as soon as we have a map + marker.
        // Some setups (privacy extensions) can interfere with Maps events.
        setState({ status: "ready" });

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
      if (readyTimeout) {
        window.clearTimeout(readyTimeout);
      }
      if (fallbackTimeout) {
        window.clearTimeout(fallbackTimeout);
      }
    };
  }, [explicitCoords, location, renderMode]);

  if (renderMode === "embed") {
    const hasCoords = isFiniteNumber(lat) && isFiniteNumber(lng);
    const query = hasCoords ? `${lat},${lng}` : location;
    const src = `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;

    return (
      <div className={className ?? "h-64 w-full"}>
        <div className="relative h-full w-full overflow-hidden rounded-lg bg-gray-100">
          <iframe
            title={location}
            src={src}
            className="h-full w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          <div className="absolute left-2 top-2 rounded bg-white/90 px-2 py-1 text-xs text-gray-700 shadow">
            Embedded map (JS API blocked)
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={className ?? "h-64 w-full"}>
      <div className="relative h-full w-full overflow-hidden rounded-lg bg-gray-100">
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
  );
}
