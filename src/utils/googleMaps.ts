const GLOBAL_KEY = "__tournamentsApp_googleMaps";

type GoogleMapsGlobalState = {
  promise?: Promise<typeof google>;
  optionsSet?: boolean;
  optionsKey?: string;
};

function getGlobalState(): GoogleMapsGlobalState {
  const anyGlobal = globalThis as any;
  if (!anyGlobal[GLOBAL_KEY]) {
    anyGlobal[GLOBAL_KEY] = {} as GoogleMapsGlobalState;
  }
  return anyGlobal[GLOBAL_KEY] as GoogleMapsGlobalState;
}

function ensureAuthFailureHookInstalled() {
  const anyGlobal = globalThis as any;
  if (anyGlobal.__tournamentsApp_gmAuthHookInstalled) return;
  anyGlobal.__tournamentsApp_gmAuthHookInstalled = true;

  anyGlobal.gm_authFailure = () => {
    try {
      window.dispatchEvent(
        new CustomEvent("tournamentsApp:googleMapsAuthFailure"),
      );
    } catch {
      // ignore
    }
  };
}

export async function loadGoogleMaps() {
  // @ts-ignore
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  if (!apiKey) {
    throw new Error(
      "Google Maps API key missing. Set VITE_GOOGLE_MAPS_API_KEY in your environment.",
    );
  }

  const state = getGlobalState();

  if (!state.promise) {
    state.promise = (async () => {
      ensureAuthFailureHookInstalled();

      const { importLibrary, setOptions } =
        await import("@googlemaps/js-api-loader");

      if (!state.optionsSet) {
        setOptions({
          key: apiKey,
          v: "weekly",
        });
        state.optionsSet = true;
        state.optionsKey = apiKey;
      } else if (state.optionsKey && state.optionsKey !== apiKey) {
        console.warn(
          "Google Maps was already initialized with a different API key. Reload the page to apply the new key.",
        );
      }

      await importLibrary("maps");
      await importLibrary("places");
      await importLibrary("geocoding");

      return google;
    })();
  }

  return state.promise;
}
