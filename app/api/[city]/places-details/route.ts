import { NextResponse } from "next/server";
import { CityNotFoundError, requireCity } from "../../../../lib/cities";
import { getPlaceDetails } from "../../../../lib/google-places";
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
      placeId?: unknown;
      sessionToken?: unknown;
    };
    const placeId =
      typeof body.placeId === "string" ? body.placeId.trim() : "";
    const sessionToken =
      typeof body.sessionToken === "string" && body.sessionToken.length <= 100
        ? body.sessionToken
        : "";

    if (!placeId || placeId.length > 300) {
      return NextResponse.json(
        { error: "Missing or invalid place." },
        { status: 400 },
      );
    }

    const place = await getPlaceDetails(placeId, sessionToken);
    const region = await lookupRegionForPoint(
      city,
      place.latitude,
      place.longitude,
    ).catch(() => null);
    return NextResponse.json({ place, region });
  } catch (error) {
    if (error instanceof CityNotFoundError) {
      return NextResponse.json({ error: "City not found." }, { status: 404 });
    }
    console.error("Could not fetch Google place details:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not fetch that place's details from Google.",
      },
      { status: 400 },
    );
  }
}
