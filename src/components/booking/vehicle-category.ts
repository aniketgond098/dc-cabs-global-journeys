import fallbackSedan from "@/assets/fleet-sedan.jpg";
import fallbackSuv from "@/assets/fleet-suv.jpg";
import fallbackLuxury from "@/assets/fleet-luxury.jpg";
import fallbackCoach from "@/assets/fleet-coach.jpg";
import dzireImg from "@/assets/images/mumbai_sedan_dzire_1793629725655.webp";
import ertigaImg from "@/assets/images/mumbai_suv_ertiga_1793629726349.webp";
import crystaImg from "@/assets/images/mumbai_innova_crysta_1793629725904.webp";
import hycrossImg from "@/assets/images/mumbai_innova_hycross_1793629726794.webp";
import fortunerImg from "@/assets/images/mumbai_exclusive_fortuner_1793629727557.webp";
import camryImg from "@/assets/images/mumbai_camry_sedan_1793629728073.webp";
import mercedesImg from "@/assets/images/mumbai_luxury_mercedes_1793629728611.webp";
import vellfireImg from "@/assets/images/mumbai_luxury_vellfire_1793629728585.webp";
import urbaniaImg from "@/assets/images/mumbai_urbania_coach_1793629729539.webp";

export type Category = {
  id: string;
  code: string;
  name: string;
  passenger_capacity: number;
  luggage_capacity: number | null;
  models?: string[];
  model_availability?: Record<
    string,
    "available" | "price_on_request" | "unclassified" | "unavailable"
  >;
  pricing_type: "fixed" | "price_on_request" | "unclassified";
  display_order?: number;
  is_active?: boolean;
};

export function hasAvailableCatalogModel(category: Category): boolean {
  const models = category.models ?? [];
  if (models.length === 0) return category.pricing_type !== "unclassified";
  return models.some((model) => category.model_availability?.[model] !== "unavailable");
}

export function canUseOnlineCheckout(category: Pick<Category, "pricing_type"> | null | undefined) {
  // This is only a UI readiness check. The quote RPC still requires an exact
  // active, approved city/model rate before it creates a quote.
  return Boolean(category);
}

export function categoryImage(category: Category): string {
  const code = (category.code || "").toUpperCase();
  const name = category.name.toLowerCase();
  const models = (category.models || []).join(" ").toLowerCase();
  const text = `${name} ${models}`;

  if (code === "MUMBAI_HYCROSS_INVICTO" || /hycross|invicto/.test(text)) {
    return hycrossImg;
  }
  if (code === "MUMBAI_PREMIUM_SUV" || /crysta/.test(text)) {
    return crystaImg;
  }
  if (code === "MUMBAI_EXCLUSIVE_SUV" || /fortuner|carnival/.test(text)) {
    return fortunerImg;
  }
  if (code === "MUMBAI_LUXURY_VAN" || /vellfire|v-class|gle 350|luxury van/.test(text)) {
    return vellfireImg;
  }
  if (code === "MUMBAI_PREMIUM_SEDAN" || /camry/.test(text)) {
    return camryImg;
  }
  if (code === "MUMBAI_LUXURY_SEDAN" || /bmw|audi|mercedes|luxury sedan/.test(text)) {
    return mercedesImg;
  }
  if (code === "MUMBAI_GROUP_COACH" || /urbania|bharatbenz|volvo|coach|bus|group/.test(text)) {
    return urbaniaImg;
  }
  if (code === "MUMBAI_SUV" || /ertiga|rumion/.test(text)) {
    return ertigaImg;
  }
  if (code === "MUMBAI_SEDAN" || /dzire|alma/.test(text)) {
    return dzireImg;
  }

  if (/coach|bus|group/.test(text)) return fallbackCoach;
  if (/luxury|premium|executive/.test(text)) return fallbackLuxury;
  if (/suv|muv/.test(text)) return fallbackSuv;
  return fallbackSedan;
}
