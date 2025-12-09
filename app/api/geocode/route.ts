import { NextResponse } from "next/server";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") || "";

    if (!q) return NextResponse.json([], { status: 400 });

    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&countrycodes=in&q=${encodeURIComponent(
        q
    )}`;
    try {
        const r = await fetch(url, {
            headers: { "User-Agent": "MyApp/1.0 (malj14326@gmail.com)" },
        });
        const data = await r.json();
        return NextResponse.json(data);
    } catch (e) {
        console.log(e)
        return NextResponse.json([], { status: 500 });
    }
}
