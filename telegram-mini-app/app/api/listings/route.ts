import { getListingFeedConfig, mapPublicListings } from "@/lib/listings";

const PUBLIC_LISTINGS_ENDPOINT = "https://hulu-market-backend.onrender.com/api/channels";
const PAGE_SIZE = 12;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: string | null, fallback: number): number {
  if (!value || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export async function GET(request: Request): Promise<Response> {
  const requestUrl = new URL(request.url);
  const categoryId = requestUrl.searchParams.get("category") || "";
  const feed = getListingFeedConfig(categoryId);
  if (!feed) {
    return Response.json({ error: "No verified public listing feed is available for this category." }, { status: 404 });
  }

  const page = positiveInteger(requestUrl.searchParams.get("page"), 1);
  const upstreamUrl = new URL(PUBLIC_LISTINGS_ENDPOINT);
  upstreamUrl.searchParams.set("listing_type", feed.listingType);
  upstreamUrl.searchParams.set("page", String(page));
  upstreamUrl.searchParams.set("limit", String(PAGE_SIZE));

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: "application/json" },
      next: { revalidate: 60 },
    });
    if (!upstream.ok) {
      console.error(`[Mini App API] Public listings endpoint returned HTTP ${upstream.status}.`);
      return Response.json({ error: "Marketplace listings are temporarily unavailable." }, { status: 502 });
    }

    const payload: unknown = await upstream.json();
    if (!isRecord(payload) || payload.success !== true || !Array.isArray(payload.channels)) {
      console.error("[Mini App API] Public listings endpoint returned an invalid response.");
      return Response.json({ error: "Marketplace listings are temporarily unavailable." }, { status: 502 });
    }

    const pagination = isRecord(payload.pagination) ? payload.pagination : {};
    const totalPages =
      typeof pagination.totalPages === "number" &&
      Number.isSafeInteger(pagination.totalPages) &&
      pagination.totalPages > 0
        ? pagination.totalPages
        : 1;
    const total =
      typeof pagination.total === "number" &&
      Number.isSafeInteger(pagination.total) &&
      pagination.total >= 0
        ? pagination.total
        : null;

    return Response.json({
      listings: mapPublicListings(payload.channels, feed.listingType),
      page,
      totalPages,
      total,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown request error";
    console.error(`[Mini App API] Public listings request failed: ${message}`);
    return Response.json({ error: "Marketplace listings are temporarily unavailable." }, { status: 502 });
  }
}
