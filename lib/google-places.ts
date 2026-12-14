import { getGoogleAccessToken } from "./google-auth";

export type PlaceSuggestion = {
  placeId: string;
  mainText: string;
  secondaryText: string;
  text: string;
};

export type PlaceDetails = {
  placeId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
};

type AutocompleteResponse = {
  suggestions?: {
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: {
        mainText?: { text?: string };
        secondaryText?: { text?: string };
      };
    };
  }[];
  error?: { code?: number; message?: string; status?: string };
};

type PlaceDetailsResponse = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  error?: { code?: number; message?: string; status?: string };
};

async function placesHeaders(fieldMask: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Goog-FieldMask": fieldMask,
  };
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (apiKey) {
    headers["X-Goog-Api-Key"] = apiKey;
    return headers;
  }
  const { token } = await getGoogleAccessToken();
  headers.Authorization = `Bearer ${token}`;
  return headers;
}

function googleErrorMessage(data: {
  message?: string;
  status?: string;
}): string {
  const message = data.message ?? "";
  if (
    message.includes("has not been used") ||
    message.includes("it is disabled") ||
    data.status === "PERMISSION_DENIED"
  ) {
    return "Google Places API is not enabled for this project. Enable Places API (New) in the Google Cloud console and try again.";
  }
  if (message.toLowerCase().includes("billing")) {
    return "Google billing is not enabled for this project, which Places search requires.";
  }
  return message || "Google Places search failed.";
}

export async function autocompletePlaces(
  input: string,
  sessionToken: string,
  center: { lat: number; lon: number } | null,
): Promise<PlaceSuggestion[]> {
  const response = await fetch(
    "https://places.googleapis.com/v1/places:autocomplete",
    {
      method: "POST",
      headers: await placesHeaders(
        "suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat",
      ),
      body: JSON.stringify({
        input,
        sessionToken,
        regionCode: "IN",
        languageCode: "en",
        ...(center
          ? {
              locationBias: {
                circle: { center: { latitude: center.lat, longitude: center.lon }, radius: 50000 },
              },
            }
          : {}),
      }),
      cache: "no-store",
    },
  );

  const data = (await response.json().catch(() => null)) as
    | AutocompleteResponse
    | null;

  if (!response.ok) {
    throw new Error(googleErrorMessage(data?.error ?? {}));
  }

  return (data?.suggestions ?? []).flatMap((suggestion) => {
    const prediction = suggestion.placePrediction;
    if (!prediction?.placeId) return [];
    return [
      {
        placeId: prediction.placeId,
        mainText:
          prediction.structuredFormat?.mainText?.text ??
          prediction.text?.text ??
          prediction.placeId,
        secondaryText: prediction.structuredFormat?.secondaryText?.text ?? "",
        text: prediction.text?.text ?? "",
      },
    ];
  });
}

export async function getPlaceDetails(
  placeId: string,
  sessionToken: string,
): Promise<PlaceDetails> {
  const url = new URL(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
  );
  if (sessionToken) url.searchParams.set("sessionToken", sessionToken);

  const response = await fetch(url, {
    headers: await placesHeaders("id,displayName,formattedAddress,location"),
    cache: "no-store",
  });

  const data = (await response.json().catch(() => null)) as
    | PlaceDetailsResponse
    | null;

  if (!response.ok) {
    throw new Error(googleErrorMessage(data?.error ?? {}));
  }

  const latitude = data?.location?.latitude;
  const longitude = data?.location?.longitude;
  if (!data?.id || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error("Google could not provide coordinates for that place.");
  }

  return {
    placeId: data.id,
    name: data.displayName?.text ?? data.formattedAddress ?? placeId,
    address: data.formattedAddress ?? "",
    latitude: latitude as number,
    longitude: longitude as number,
  };
}
