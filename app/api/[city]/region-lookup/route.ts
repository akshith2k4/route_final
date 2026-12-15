import { NextResponse } from "next/server";
import { CityNotFoundError, requireCity } from "../../../../lib/cities";
import { lookupRegionForPoint } from "../../../../lib/region-lookup";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ city: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const { city } = await context.params;
    await requireCity(city);
    const body = (await request.json()) as {
      lat?: unknown;
      lon?: unknown;
    };
    const lat = typeof body.lat === "number" ? body.lat : Number(body.lat);
    const lon = typeof body.lon === "number" ? body.lon : Number(body.lon);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      return NextResponse.json(
        { error: "Valid latitude and longitude are required." },
        { status: 400 },
      );
    }

    const region = await lookupRegionForPoint(city, lat, lon);
    return NextResponse.json({ region });
  } catch (error) {
    if (error instanceof CityNotFoundError) {
      return NextResponse.json({ error: "City not found." }, { status: 404 });
    }
    console.error("Could not look up region:", error);
    return NextResponse.json(
      { error: "Could not determine the region for that location." },
      { status: 500 },
    );
  }
}
