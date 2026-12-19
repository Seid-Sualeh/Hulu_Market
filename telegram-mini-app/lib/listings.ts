export interface PublicListing {
  id: number;
  title: string;
  category: string | null;
  description: string | null;
  price: string | number | null;
  status: "active";
  imageUrl: string | null;
}

const PUBLIC_BACKEND_ORIGIN = "https://hulu-market-backend.onrender.com";

interface ListingFeedConfig {
  listingType: string;
  detailPath: (id: number) => string;
}

const LISTING_FEEDS: Record<string, ListingFeedConfig | null> = {
  "social-media": {
    listingType: "social-media",
    detailPath: (id) => `/social-media?channel=${id}`,
  },
  "digital-products": {
    listingType: "ebooks-digital",
    detailPath: (id) => `/digital-products/${id}`,
  },
  electronics: null,
  vehicles: null,
  "houses-properties": null,
  "educational-resources": null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function publicImageUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const imagePath = value.trim();
  if (
    imagePath.startsWith("/uploads/public/") ||
    imagePath.startsWith("/api/uploads/public/")
  ) {
    return new URL(imagePath, PUBLIC_BACKEND_ORIGIN).toString();
  }
  try {
    const url = new URL(imagePath);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function getListingFeedConfig(categoryId: string): ListingFeedConfig | null {
  return Object.prototype.hasOwnProperty.call(LISTING_FEEDS, categoryId)
    ? LISTING_FEEDS[categoryId]
    : null;
}

export function mapPublicListing(
  value: unknown,
  expectedListingType: string
): PublicListing | null {
  if (!isRecord(value) || value.status !== "active") return null;
  if (
    typeof value.listing_type !== "string" ||
    value.listing_type.toLowerCase() !== expectedListingType
  ) {
    return null;
  }

  const rawId = value.id;
  const id =
    typeof rawId === "number"
      ? rawId
      : typeof rawId === "string" && /^\d+$/.test(rawId)
        ? Number(rawId)
        : NaN;
  const rawTitle = value.title ?? value.name;
  if (!Number.isSafeInteger(id) || id <= 0 || typeof rawTitle !== "string" || !rawTitle.trim()) {
    return null;
  }

  const category =
    typeof value.category === "string" && value.category.trim() ? value.category.trim() : null;
  const description =
    typeof value.description === "string" && value.description.trim()
      ? value.description.trim()
      : null;
  let price: string | number | null = null;
  if (typeof value.price === "number" && Number.isFinite(value.price)) {
    price = value.price;
  } else if (typeof value.price === "string" && value.price.trim()) {
    price = value.price.trim();
  }

  return {
    id,
    title: rawTitle.trim(),
    category,
    description,
    price,
    status: "active",
    imageUrl: publicImageUrl(value.screenshot_url),
  };
}

export function mapPublicListings(
  values: unknown[],
  expectedListingType: string
): PublicListing[] {
  return values.flatMap((value) => {
    const listing = mapPublicListing(value, expectedListingType);
    return listing ? [listing] : [];
  });
}

export function buildWebsiteListingUrl(
  websiteBaseUrl: string,
  categoryId: string,
  listingId: number
): string | null {
  if (!Number.isSafeInteger(listingId) || listingId <= 0) return null;
  const feed = getListingFeedConfig(categoryId);
  if (!feed) return null;
  return `${websiteBaseUrl.replace(/\/+$/, "")}${feed.detailPath(listingId)}`;
}
