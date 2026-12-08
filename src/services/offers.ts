import supabase from "../utils/supabase";

export type Offer = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  description: string;
  image_url: string | null;
  image_alt: string | null;
  price: number;
  currency: string;
  status: "draft" | "active" | "archived";
  starts_at: string | null;
  ends_at: string | null;
  display_order: number;
};

export const getActiveOffers = async (): Promise<Offer[]> => {
  const { data, error } = await supabase
    .from("offers")
    .select("id, title, slug, summary, description, image_url, image_alt, price, currency, status, starts_at, ends_at, display_order")
    .eq("status", "active")
    .order("display_order", { ascending: true });

  if (error) {
    console.error("Error al obtener ofertas:", error);
    return [];
  }

  const now = Date.now();

  return (data as Offer[]).filter((offer) => {
    const startsAt = offer.starts_at ? new Date(offer.starts_at).getTime() : null;
    const endsAt = offer.ends_at ? new Date(offer.ends_at).getTime() : null;
    return (startsAt === null || startsAt <= now) && (endsAt === null || endsAt >= now);
  });
};

export const getOfferBySlug = async (slug: string): Promise<Offer> => {
  const { data, error } = await supabase
    .from("offers")
    .select("id, title, slug, summary, description, image_url, image_alt, price, currency, status, starts_at, ends_at, display_order")
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("OFFER_NOT_FOUND");

  const offer = data as Offer;
  const now = Date.now();
  if (
    (offer.starts_at && new Date(offer.starts_at).getTime() > now) ||
    (offer.ends_at && new Date(offer.ends_at).getTime() < now)
  ) {
    throw new Error("OFFER_NOT_FOUND");
  }

  return offer;
};
