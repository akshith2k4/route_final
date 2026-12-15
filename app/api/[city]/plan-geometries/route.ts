import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "../../../../lib/db";
import { cityDatasets } from "../../../../db/schema";
import {
  CityNotFoundError,
  clearCityCache,
  requireCity,
} from "../../../../lib/cities";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ city: string }>;
};

type PlanGeometryPayload = {
  routes?: Record<string, [number, number][]>;
};

let persistQueue: Promise<void> = Promise.resolve();

/**
 * Persists a freshly fetched road geometry for a route into the city's
 * `plan_geometries` dataset so subsequent page loads start with a path that
 * matches the current stop sequence instead of a stale one.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { city } = await context.params;
    await requireCity(city);
    const body = (await request.json()) as {
      routeId?: unknown;
      coordinates?: unknown;
    };
    const routeId =
      typeof body.routeId === "string" ? body.routeId.trim() : "";
    const coordinates = body.coordinates;

    if (!routeId || routeId.length > 160) {
      return NextResponse.json(
        { error: "A valid route id is required." },
        { status: 400 },
      );
    }
    if (
      !Array.isArray(coordinates) ||
      coordinates.length < 2 ||
      coordinates.length > 20000 ||
      coordinates.some(
        (point) =>
          !Array.isArray(point) ||
          point.length !== 2 ||
          typeof point[0] !== "number" ||
          typeof point[1] !== "number" ||
          !Number.isFinite(point[0]) ||
          !Number.isFinite(point[1]) ||
          point[0] < -90 ||
          point[0] > 90 ||
          point[1] < -180 ||
          point[1] > 180,
      )
    ) {
      return NextResponse.json(
        { error: "A valid coordinate list is required." },
        { status: 400 },
      );
    }

    const validCoordinates = coordinates as [number, number][];
    const datasetId = `${city}:plan_geometries`;

    let failed = false;
    const task = persistQueue.then(async () => {
      const [existing] = await db
        .select({ payload: cityDatasets.payload })
        .from(cityDatasets)
        .where(eq(cityDatasets.id, datasetId))
        .limit(1);
      const current = (existing?.payload ?? {}) as PlanGeometryPayload;
      const nextPayload: PlanGeometryPayload = {
        ...current,
        routes: {
          ...(current.routes ?? {}),
          [routeId]: validCoordinates,
        },
      };

      if (existing) {
        await db
          .update(cityDatasets)
          .set({ payload: nextPayload as never, updatedAt: new Date() })
          .where(eq(cityDatasets.id, datasetId));
      } else {
        await db.insert(cityDatasets).values({
          id: datasetId,
          cityId: city,
          kind: "plan_geometries",
          payload: nextPayload as never,
          generatedAt: new Date(),
        });
      }
      clearCityCache(city);
    }).catch((error) => {
      failed = true;
      throw error;
    });
    persistQueue = task.catch(() => undefined);
    await task;

    if (failed) {
      return NextResponse.json(
        { error: "Could not save the geometry." },
        { status: 500 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CityNotFoundError) {
      return NextResponse.json({ error: "City not found." }, { status: 404 });
    }
    console.error("Could not persist plan geometry:", error);
    return NextResponse.json(
      { error: "Could not persist the plan geometry." },
      { status: 500 },
    );
  }
}
