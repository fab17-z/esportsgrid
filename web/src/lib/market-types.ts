export type Listing = {
  id: string; category: "TOPUP" | "SERVICE" | "CREW"; title: string; description: string; priceBdt: number; priceUnit: string; durationMinutes: number | null; deliveryNote: string | null;
  status: string; moderationNote?: string | null; rating: number | null; ratingCount: number; createdAt: string; sellerUsername: string; sellerName: string; sellerVerified: boolean;
};
export type ListingDetail = Listing & { isMine: boolean; reviews: { rating: number; comment: string | null; createdAt: string; reviewer: string }[]; disclaimer: string };
export type OrderItem = { id: string; listingId: string; title: string; category: Listing["category"]; quantity: number; totalBdt: number; bookingAt: string | null; status: string; createdAt: string; other: string };
export type OrderDetail = Omit<OrderItem, "other"> & { unitPriceBdt: number; buyerNote: string | null; durationMinutes: number | null; statusNote: string | null; myRole: "BUYER" | "SELLER"; buyer: string; seller: string; review: { rating: number; comment: string | null } | null; canReview: boolean; disclaimer: string };
export const CATEGORY_LABEL = { TOPUP: "Top-up", SERVICE: "Service", CREW: "Crew hire" } as const;
