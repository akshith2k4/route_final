import { NextResponse } from "next/server";
import { CityNotFoundError, requireCity } from "../../../../lib/cities";
import { autocompletePlaces } from "../../../../lib/google-places";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ city: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const { city } = await context.params;
    const cityRecord = await requireCity(city);
    const body = (await request.json()) as {
      input?: unknown;
      sessionToken?: unknown;
    };
    const input = typeof body.input === "string" ? body.input.trim() : "";
    const sessionToken =
      typeof body.sessionToken === "string" && body.sessionToken.length <= 100
        ? body.sessionToken
        : crypto.randomUUID();

    if (input.length < 3) {
      return NextResponse.json(
        { suggestions: [], error: "Type at least 3 characters to search." },
        { status: 400 },
      );
    }
    if (input.length > 200) {
      return NextResponse.json(
        { suggestions: [], error: "Search text is too long." },
        { status: 400 },
      );
    }

    const suggestions = await autocompletePlaces(input, sessionToken, {
      lat: cityRecord.centerLat,
      lon: cityRecord.centerLon,
    });
    return NextResponse.json({ suggestions });
  } catch (error) {
    if (error instanceof CityNotFoundError) {
      return NextResponse.json({ error: "City not found." }, { status: 404 });
    }
    console.error("Could not search Google Places:", error);
    return NextResponse.json(
      {
        suggestions: [],
        error:
          error instanceof Error
            ? error.message
            : "Google Places search failed.",
      },
      { status: 400 },
    );
  }
}
