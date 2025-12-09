import { NextResponse } from "next/server";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") || "";

    if (!q) return NextResponse.json([], { status: 400 });

    // approximate bounding box for Maharashtra (to bias results). It's OK if some results fall outside.
    const maharashtra_viewbox = "72.6,15.6,80.9,22.1"; // lon_left, lat_bottom, lon_right, lat_top

    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&countrycodes=in&viewbox=${encodeURIComponent(
        maharashtra_viewbox
    )}&bounded=0&q=${encodeURIComponent(q)}`;

    try {
        const r = await fetch(url, {
            headers: { "User-Agent": "MyApp/1.0 (malj14326@gmail.com)" },
        });
        const data = await r.json();
        // optionally filter to ensure address state includes 'Maharashtra'
        const filtered = Array.isArray(data) ? data.filter((d: any) => {
            const st = (d.address?.state || "").toLowerCase();
            return st.includes("maharashtra") || true; // keep true to avoid dropping useful matches — change to strict if desired
        }) : [];
        return NextResponse.json(filtered.slice(0, 6));
    } catch (e) {
        console.log(e)
        return NextResponse.json([], { status: 500 });
    }
}
