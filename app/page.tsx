"use client";

import React, { useEffect, useState, useRef } from "react";
import dynamic from "next/dynamic";
import debounce from "lodash.debounce";
import "leaflet/dist/leaflet.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Loader2, MapPin, AlertCircle, CheckCircle2 } from "lucide-react";

// Dynamically import react-leaflet components
const MapContainer = dynamic(
  () => import("react-leaflet").then((m) => m.MapContainer),
  { ssr: false }
);
const TileLayer = dynamic(
  () => import("react-leaflet").then((m) => m.TileLayer),
  { ssr: false }
);
const Marker = dynamic(() => import("react-leaflet").then((m) => m.Marker), {
  ssr: false,
});
const Popup = dynamic(() => import("react-leaflet").then((m) => m.Popup), {
  ssr: false,
});

// ---------- Utility functions ----------
function haversineDistance(
  [lat1, lon1]: [number, number],
  [lat2, lon2]: [number, number]
) {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const R = 6371e3; // meters
  const φ1 = toRad(lat1);
  const φ2 = toRad(lat2);
  const Δφ = toRad(lat2 - lat1);
  const Δλ = toRad(lon2 - lon1);
  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function normalize(str?: string) {
  return (str || "").toLowerCase().replace(/[.,]/g, "").trim();
}

function simpleSimilarity(a: string, b: string) {
  a = normalize(a);
  b = normalize(b);
  if (!a || !b) return 0;
  if (a.includes(b) || b.includes(a)) return 1;
  const sa = new Set(a.split(/\s+/));
  const sb = new Set(b.split(/\s+/));
  let common = 0;
  sa.forEach((t) => {
    if (sb.has(t)) common++;
  });
  return common / Math.max(sa.size, sb.size);
}

// ---------- Simple in-memory semantic cache ----------
const semanticCache: Array<{
  lat: number;
  lon: number;
  address: string;
  parsed: any;
  ts: number;
}> = [];

function cacheLookupByLatLon(
  lat: number,
  lon: number,
  q?: string,
  radiusMeters = 500
) {
  let best = null;
  let bestScore = 0;
  for (const e of semanticCache) {
    const d = haversineDistance([lat, lon], [e.lat, e.lon]);
    if (d <= radiusMeters) {
      const sim = q ? simpleSimilarity(q, e.address) : 1;
      const score = (1 - d / radiusMeters) * 0.6 + sim * 0.4;
      if (score > bestScore) {
        best = e;
        bestScore = score;
      }
    }
  }
  return best;
}

function addToCache(lat: number, lon: number, address: string, parsed: any) {
  semanticCache.push({ lat, lon, address, parsed, ts: Date.now() });
  if (semanticCache.length > 200) semanticCache.shift();
}

export default function Page() {
  const [status, setStatus] = useState<
    "idle" | "granted" | "denied" | "loading"
  >("idle");
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(
    null
  );
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [parsed, setParsed] = useState<any>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const mapRef = useRef<any>(null);

  // Reverse geocode function
  async function reverseGeocode(lat: number, lon: number) {
    try {
      const res = await fetch(`/api/reverse?lat=${lat}&lon=${lon}`);
      const data = await res.json();
      if (data && data.display_name) {
        const addressDetails = data.address || {};
        setQuery(data.display_name);
        setSelected({
          lat,
          lon,
          display_name: data.display_name,
        });
        setParsed(addressDetails);
        // Add to cache
        addToCache(lat, lon, data.display_name, addressDetails);
      }
    } catch (error) {
      console.error("Reverse geocoding failed:", error);
    }
  }

  useEffect(() => {
    // Fix Leaflet icon issue dynamically to avoid SSR window error
    (async () => {
      const L = (await import("leaflet")).default;
      // @ts-ignore
      delete L.Icon.Default.prototype._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl:
          "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
        iconUrl:
          "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
        shadowUrl:
          "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
      });
    })();

    if (!("geolocation" in navigator)) {
      setStatus("denied");
      return;
    }
    setStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setCoords({ lat: latitude, lon: longitude });
        setStatus("granted");
        // Automatically reverse geocode
        reverseGeocode(latitude, longitude);
      },
      (err) => {
        console.error(err);
        setStatus("denied");
      },
      { timeout: 10000 }
    );
  }, []);

  const fetchSuggestions = useRef(
    debounce(async (q: string) => {
      if (!q || q.length < 3) {
        setSuggestions([]);
        return;
      }
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setSuggestions(data || []);
      } catch (e) {
        setSuggestions([]);
      }
    }, 350)
  ).current;

  useEffect(() => {
    // If the query matches the selected item, don't fetch suggestions again
    if (selected && query === selected.display_name) {
      return;
    }
    fetchSuggestions(query);
  }, [query, selected]);

  // Update map view when coords change
  useEffect(() => {
    if (coords && mapRef.current) {
      mapRef.current.flyTo([coords.lat, coords.lon], 15);
    }
  }, [coords]);

  async function geocodeAndShow(q: string) {
    if (!q) return;
    setIsGeocoding(true);
    setSuggestions([]); // Clear suggestions on search

    try {
      // Cache lookup by text
      const cachedByText = semanticCache.find(
        (e) => simpleSimilarity(q, e.address) > 0.9
      );
      if (cachedByText) {
        setSelected({
          lat: cachedByText.lat,
          lon: cachedByText.lon,
          display_name: cachedByText.address,
        });
        setParsed(cachedByText.parsed);
        setCoords({ lat: cachedByText.lat, lon: cachedByText.lon });
        setIsGeocoding(false);
        return;
      }

      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
      const body = await res.json();
      if (!body || body.length === 0) {
        setIsGeocoding(false);
        return;
      }
      const best = body[0];
      const lat = parseFloat(best.lat);
      const lon = parseFloat(best.lon);

      const near = cacheLookupByLatLon(lat, lon, q, 800);
      if (near) {
        setSelected({
          lat: near.lat,
          lon: near.lon,
          display_name: near.address,
        });
        setParsed(near.parsed);
        setCoords({ lat: near.lat, lon: near.lon });
        setIsGeocoding(false);
        return;
      }

      const parsedAddress = best.address || {};
      addToCache(lat, lon, best.display_name || q, parsedAddress);
      setSelected({ lat, lon, display_name: best.display_name });
      setParsed(parsedAddress);
      setCoords({ lat, lon });
    } catch (error) {
      console.error("Geocoding error:", error);
    } finally {
      setIsGeocoding(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8 font-sans">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">
            Location Picker
          </h1>
          <div className="flex items-center gap-2">
            {status === "loading" && (
              <span className="flex items-center text-sm text-blue-600 bg-blue-50 px-3 py-1 rounded-full border border-blue-100">
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Locating...
              </span>
            )}
            {status === "granted" && (
              <span className="flex items-center text-sm text-green-600 bg-green-50 px-3 py-1 rounded-full border border-green-100">
                <CheckCircle2 className="w-4 h-4 mr-2" />
                Location Access Granted
              </span>
            )}
            {status === "denied" && (
              <span className="flex items-center text-sm text-red-600 bg-red-50 px-3 py-1 rounded-full border border-red-100">
                <AlertCircle className="w-4 h-4 mr-2" />
                Location Access Denied
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-6">
            <Card className="shadow-sm border-gray-200">
              <CardHeader>
                <CardTitle className="text-lg">Search Address</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="relative">
                  <Label htmlFor="address-input" className="sr-only">
                    Address
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="address-input"
                      placeholder="Search India (Maharashtra)..."
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onFocus={() => setIsFocused(true)}
                      onBlur={() => setIsFocused(false)}
                      className="flex-1"
                    />
                    <Button
                      onClick={() => geocodeAndShow(query)}
                      disabled={isGeocoding || !query}
                    >
                      {isGeocoding ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <MapPin className="w-4 h-4" />
                      )}
                    </Button>
                  </div>

                  {suggestions.length > 0 && isFocused && (
                    <div
                      onMouseDown={(e) => e.preventDefault()}
                      className="absolute top-full left-0 right-0 mt-1 bg-white border rounded-md shadow-lg z-50 max-h-60 overflow-auto"
                    >
                      {suggestions.map((s, i) => (
                        <div
                          key={i}
                          className="p-2 hover:bg-gray-50 cursor-pointer text-sm border-b last:border-b-0"
                          onClick={() => {
                            setQuery(s.display_name);
                            setSuggestions([]);
                            geocodeAndShow(s.display_name);
                          }}
                        >
                          {s.display_name}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {parsed && (
              <Card className="shadow-sm border-gray-200 animate-in fade-in slide-in-from-bottom-4 duration-500">
                <CardHeader>
                  <CardTitle className="text-lg">Address Details</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3 text-sm">
                    <div className="grid grid-cols-3 gap-2 border-b pb-2">
                      <span className="font-medium text-gray-500">House</span>
                      <span className="col-span-2 text-gray-900">
                        {parsed.house_number || parsed.house || "-"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-b pb-2">
                      <span className="font-medium text-gray-500">Street</span>
                      <span className="col-span-2 text-gray-900">
                        {parsed.road || parsed.footway || "-"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-b pb-2">
                      <span className="font-medium text-gray-500">Area</span>
                      <span className="col-span-2 text-gray-900">
                        {parsed.neighbourhood || parsed.suburb || "-"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-b pb-2">
                      <span className="font-medium text-gray-500">City</span>
                      <span className="col-span-2 text-gray-900">
                        {parsed.city || parsed.town || parsed.village || "-"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-b pb-2">
                      <span className="font-medium text-gray-500">State</span>
                      <span className="col-span-2 text-gray-900">
                        {parsed.state || "-"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <span className="font-medium text-gray-500">Pincode</span>
                      <span className="col-span-2 text-gray-900">
                        {parsed.postcode || "-"}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:col-span-2">
            <Card className="h-[600px] shadow-sm border-gray-200 overflow-hidden relative">
              {coords ? (
                <MapContainer
                  center={[coords.lat, coords.lon]}
                  zoom={15}
                  style={{ height: "100%", width: "100%" }}
                  ref={mapRef}
                >
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <Marker position={[coords.lat, coords.lon]}>
                    <Popup>{selected?.display_name || query}</Popup>
                  </Marker>
                </MapContainer>
              ) : (
                <div className="h-full w-full flex flex-col items-center justify-center bg-gray-50 text-gray-500 gap-4">
                  <MapPin className="w-12 h-12 opacity-20" />
                  <p>
                    Allow location access or search for an address to view map
                  </p>
                </div>
              )}
            </Card>
          </div>
        </div>

        {/* Dev Cache Inspector */}
        <div className="mt-8">
          <details className="group">
            <summary className="cursor-pointer text-sm font-medium text-gray-500 hover:text-gray-900 select-none">
              Developer: Semantic Cache Inspector
            </summary>
            <div className="mt-2 p-4 bg-gray-900 text-gray-50 rounded-md overflow-auto max-h-60 text-xs font-mono">
              {JSON.stringify(semanticCache.slice().reverse(), null, 2)}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
