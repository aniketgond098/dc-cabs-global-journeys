import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { BookingDatabase } from "@/lib/booking-api";

type AdminUser = { id: string; email: string | null };
type AdminProfile = { role: string; isActive: boolean };

export type AdminAuthProvider = {
  getUser(accessToken: string): Promise<AdminUser | null>;
  getProfile(userId: string): Promise<AdminProfile | null>;
};

export type AdminAuthorization =
  { ok: true; user: AdminUser; role: "admin" } | { ok: false; response: Response };

const responseHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: responseHeaders });
}

function adminError(code: string, message: string, status: number): Response {
  return json({ error: { code, message } }, status);
}

function safeErrorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(code) ? code : null;
}

export function createAdminAuthProvider(database: SupabaseClient): AdminAuthProvider {
  return {
    async getUser(accessToken) {
      const { data, error } = await database.auth.getUser(accessToken);
      if (error) {
        const status = (error as { status?: unknown }).status;
        if (status === 401 || status === 403) return null;
        throw error;
      }
      return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
    },
    async getProfile(userId) {
      const { data, error } = await database
        .from("admin_profiles")
        .select("role,is_active")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const profile = data as unknown as { role: string; is_active: boolean };
      return { role: profile.role, isActive: profile.is_active };
    },
  };
}

export async function authorizeAdminRequest(
  request: Request,
  provider: AdminAuthProvider,
): Promise<AdminAuthorization> {
  const authorization = request.headers.get("authorization");
  const match = authorization?.match(/^Bearer\s+([A-Za-z0-9._~-]{20,8192})$/i);
  if (!match?.[1]) {
    return {
      ok: false,
      response: adminError("admin_auth_required", "Admin sign-in is required.", 401),
    };
  }

  try {
    const user = await provider.getUser(match[1]);
    if (!user) {
      return {
        ok: false,
        response: adminError("admin_auth_required", "Admin sign-in is required.", 401),
      };
    }
    const profile = await provider.getProfile(user.id);
    if (!profile || !profile.isActive || profile.role !== "admin") {
      return {
        ok: false,
        response: adminError(
          "admin_access_denied",
          "This account is not authorized for the admin dashboard.",
          403,
        ),
      };
    }
    return { ok: true, user, role: "admin" };
  } catch (cause) {
    console.error("[admin] authorization lookup failed", safeErrorCode(cause));
    return {
      ok: false,
      response: adminError(
        "admin_auth_unavailable",
        "Admin access could not be verified. Try again shortly.",
        503,
      ),
    };
  }
}

export async function handleAdminSession(
  request: Request,
  database: BookingDatabase,
  provider = createAdminAuthProvider(database),
): Promise<Response> {
  if (request.method !== "GET") return adminError("method_not_allowed", "Method not allowed.", 405);
  const authorization = await authorizeAdminRequest(request, provider);
  if (!authorization.ok) return authorization.response;
  return json({ user: authorization.user, role: authorization.role });
}

const statuses = [
  "payment_pending",
  "confirmed",
  "driver_assigned",
  "in_progress",
  "completed",
  "cancelled",
  "abandoned_unpaid",
  "refund_processed",
] as const;
const tripTypes = ["local", "outstation", "airport_transfer", "point_to_point", "tour"] as const;

export async function handleAdminBookings(
  request: Request,
  database: BookingDatabase,
  provider = createAdminAuthProvider(database),
): Promise<Response> {
  if (request.method !== "GET") return adminError("method_not_allowed", "Method not allowed.", 405);
  const authorization = await authorizeAdminRequest(request, provider);
  if (!authorization.ok) return authorization.response;

  const params = new URL(request.url).searchParams;
  const rawPage = Number(params.get("page") ?? 1);
  const rawPageSize = Number(params.get("page_size") ?? 25);
  if (
    !Number.isInteger(rawPage) ||
    rawPage < 1 ||
    rawPage > 5000 ||
    !Number.isInteger(rawPageSize) ||
    rawPageSize < 1 ||
    rawPageSize > 100
  ) {
    return adminError("invalid_request", "The booking page request is invalid.", 400);
  }
  const status = params.get("status");
  const tripType = params.get("trip_type");
  const search = params.get("search")?.trim() ?? "";
  if (
    (status && !statuses.includes(status as (typeof statuses)[number])) ||
    (tripType && !tripTypes.includes(tripType as (typeof tripTypes)[number])) ||
    search.length > 80
  ) {
    return adminError("invalid_request", "The booking filters are invalid.", 400);
  }

  const offset = (rawPage - 1) * rawPageSize;
  let query = database
    .from("bookings")
    .select(
      "id,booking_reference,quote_id,customer_id,vehicle_category_id,assigned_vehicle_id,trip_type,package_tier,origin_city_id,origin_location_id,destination_city_id,destination_location_id,origin_address,destination_address,route_distance_km,route_estimated_duration_hours,route_metric_source,pickup_at,trip_days,passenger_count,currency_code,subtotal,tax_amount,total_amount,pricing_snapshot,status,payment_status,special_instructions,cancellation_reason,confirmed_at,driver_assigned_at,started_at,completed_at,cancelled_at,payment_pending_expires_at,created_at,updated_at",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(offset, offset + rawPageSize - 1);
  if (status) query = query.eq("status", status);
  if (tripType) query = query.eq("trip_type", tripType);
  if (search) query = query.ilike("booking_reference", `%${search.replace(/[\\%_]/g, "\\$&")}%`);

  const { data, error, count } = await query;
  if (error) {
    console.error("[admin] booking list failed", safeErrorCode(error));
    return adminError("admin_data_unavailable", "Bookings could not be loaded.", 503);
  }
  const rows = (data ?? []) as unknown as Array<
    Record<string, unknown> & {
      id: string;
      customer_id: string;
      vehicle_category_id: string;
      origin_city_id: string;
      destination_city_id: string | null;
      origin_location_id: string | null;
      destination_location_id: string | null;
    }
  >;
  if (rows.length === 0)
    return json({ data: [], total: count ?? 0, page: rawPage, pageSize: rawPageSize });

  const unique = (values: Array<string | null | undefined>) => [
    ...new Set(values.filter((value): value is string => Boolean(value))),
  ];
  const customerIds = unique(rows.map((row) => row.customer_id));
  const categoryIds = unique(rows.map((row) => row.vehicle_category_id));
  const cityIds = unique(rows.flatMap((row) => [row.origin_city_id, row.destination_city_id]));
  const locationIds = unique(
    rows.flatMap((row) => [row.origin_location_id, row.destination_location_id]),
  );
  const bookingIds = rows.map((row) => row.id);

  const [customersResult, categoriesResult, citiesResult, locationsResult, paymentsResult] =
    await Promise.all([
      database
        .from("customers")
        .select("id,full_name,email,phone,company_name")
        .in("id", customerIds),
      database.from("vehicle_categories").select("id,name,code,models").in("id", categoryIds),
      database.from("cities").select("id,name").in("id", cityIds),
      locationIds.length
        ? database.from("locations").select("id,name,address").in("id", locationIds)
        : Promise.resolve({ data: [], error: null }),
      database
        .from("payments")
        .select("booking_id,status,amount_due,amount_paid,amount_refunded")
        .in("booking_id", bookingIds),
    ]);
  const detailErrors = [
    customersResult.error,
    categoriesResult.error,
    citiesResult.error,
    locationsResult.error,
    paymentsResult.error,
  ].filter(Boolean);
  if (detailErrors.length) {
    console.error("[admin] booking details failed", safeErrorCode(detailErrors[0]));
    return adminError("admin_data_unavailable", "Booking details could not be loaded.", 503);
  }

  const byId = <T extends { id: string }>(items: T[] | null | undefined) =>
    new Map((items ?? []).map((item) => [item.id, item]));
  const customers = byId(
    customersResult.data as Array<{
      id: string;
      full_name: string;
      email: string;
      phone: string;
      company_name: string | null;
    }> | null,
  );
  const categories = byId(
    categoriesResult.data as Array<{
      id: string;
      name: string;
      code: string;
      models: string[];
    }> | null,
  );
  const cities = byId(citiesResult.data as Array<{ id: string; name: string }> | null);
  const locations = byId(
    locationsResult.data as Array<{ id: string; name: string; address: string | null }> | null,
  );
  const payments = new Map(
    (
      (paymentsResult.data ?? []) as Array<{
        booking_id: string;
        status: string;
        amount_due: number;
        amount_paid: number;
        amount_refunded: number;
      }>
    ).map((payment) => [payment.booking_id, payment]),
  );

  return json({
    data: rows.map((row) => ({
      ...row,
      customer: customers.get(row.customer_id) ?? null,
      vehicleCategory: categories.get(row.vehicle_category_id) ?? null,
      originCity: cities.get(row.origin_city_id)?.name ?? null,
      destinationCity: row.destination_city_id
        ? (cities.get(row.destination_city_id)?.name ?? null)
        : null,
      originLocation: row.origin_location_id
        ? (locations.get(row.origin_location_id) ?? null)
        : null,
      destinationLocation: row.destination_location_id
        ? (locations.get(row.destination_location_id) ?? null)
        : null,
      payment: payments.get(row.id) ?? null,
    })),
    total: count ?? 0,
    page: rawPage,
    pageSize: rawPageSize,
  });
}

const CategoryFieldsSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/),
    name: z.string().trim().min(1).max(120),
    passengerCapacity: z.number().int().min(1).max(100),
    luggageCapacity: z.number().int().min(0).max(100).nullable(),
    models: z.array(z.string().trim().min(1).max(120)).max(30),
    pricingType: z.enum(["fixed", "price_on_request", "unclassified"]),
    displayOrder: z.number().int().min(0).max(10000),
    isActive: z.boolean(),
    cityAvailability: z
      .array(z.object({ cityId: z.string().uuid(), isAvailable: z.boolean() }).strict())
      .max(300)
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      new Set(value.cityAvailability?.map((entry) => entry.cityId) ?? []).size !==
      (value.cityAvailability?.length ?? 0)
    ) {
      context.addIssue({
        code: "custom",
        path: ["cityAvailability"],
        message: "Each city can appear only once.",
      });
    }
    if (
      new Set(value.models.map((model) => model.toLocaleLowerCase())).size !== value.models.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["models"],
        message: "Vehicle models must be unique.",
      });
    }
  });

export const AdminCategoryMutationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), category: CategoryFieldsSchema }).strict(),
  z
    .object({ action: z.literal("update"), id: z.string().uuid(), category: CategoryFieldsSchema })
    .strict(),
  z.object({ action: z.literal("deactivate"), id: z.string().uuid() }).strict(),
]);

async function readJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) throw new Error("invalid");
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > 20_000) throw new Error("invalid");
  const body = await request.text();
  if (body.length > 20_000) throw new Error("invalid");
  return JSON.parse(body) as unknown;
}

function categoryRpcArgs(
  userId: string,
  action: "create" | "update",
  id: string | null,
  category: z.infer<typeof CategoryFieldsSchema>,
) {
  return {
    p_actor_user_id: userId,
    p_action: action,
    p_category_id: id,
    p_code: category.code,
    p_name: category.name,
    p_passenger_capacity: category.passengerCapacity,
    p_luggage_capacity: category.luggageCapacity,
    p_models: category.models,
    p_pricing_type: category.pricingType,
    p_display_order: category.displayOrder,
    p_is_active: category.isActive,
    p_city_availability:
      category.cityAvailability?.map((entry) => ({
        cityId: entry.cityId,
        isAvailable: entry.isAvailable,
      })) ?? null,
  };
}

function categoryMutationError(error: unknown): Response {
  const code = safeErrorCode(error);
  if (code === "23505")
    return adminError("category_conflict", "A category with that code already exists.", 409);
  if (code === "P0002")
    return adminError("category_not_found", "The vehicle category was not found.", 404);
  if (code === "42501")
    return adminError(
      "admin_access_denied",
      "This account is not authorized for the admin dashboard.",
      403,
    );
  if (code === "22P02" || code === "22023" || code === "23514")
    return adminError("invalid_request", "The category details are invalid.", 400);
  console.error("[admin] category update failed", code);
  return adminError("category_update_failed", "The vehicle category could not be saved.", 503);
}

export async function handleAdminVehicleCategories(
  request: Request,
  database: BookingDatabase,
  provider = createAdminAuthProvider(database),
): Promise<Response> {
  const authorization = await authorizeAdminRequest(request, provider);
  if (!authorization.ok) return authorization.response;

  if (request.method === "GET") {
    const [categoriesResult, citiesResult, availabilityResult] = await Promise.all([
      database
        .from("vehicle_categories")
        .select(
          "id,code,name,passenger_capacity,luggage_capacity,models,pricing_type,display_order,is_active,updated_at",
        )
        .order("display_order")
        .order("name"),
      database.from("cities").select("id,name,timezone,is_active").order("name"),
      database
        .from("city_vehicle_categories")
        .select("city_id,vehicle_category_id,is_available,valid_from,valid_until"),
    ]);
    const failed = [categoriesResult.error, citiesResult.error, availabilityResult.error].find(
      Boolean,
    );
    if (failed) {
      console.error("[admin] vehicle catalog failed", safeErrorCode(failed));
      return adminError("admin_data_unavailable", "The vehicle catalog could not be loaded.", 503);
    }
    return json({
      categories: categoriesResult.data ?? [],
      cities: citiesResult.data ?? [],
      availability: availabilityResult.data ?? [],
    });
  }

  if (request.method !== "POST" && request.method !== "PATCH" && request.method !== "DELETE") {
    return adminError("method_not_allowed", "Method not allowed.", 405);
  }
  let payload: unknown;
  try {
    payload = await readJson(request);
  } catch {
    return adminError("invalid_request", "The category request is invalid.", 400);
  }
  const parsed = AdminCategoryMutationSchema.safeParse(payload);
  if (!parsed.success)
    return adminError("invalid_request", "The category details are invalid.", 400);

  let rpcArgs: Record<string, unknown>;
  if (parsed.data.action === "deactivate") {
    if (request.method !== "DELETE")
      return adminError("invalid_request", "The category action does not match the method.", 400);
    rpcArgs = {
      p_actor_user_id: authorization.user.id,
      p_action: "deactivate",
      p_category_id: parsed.data.id,
      p_code: null,
      p_name: null,
      p_passenger_capacity: null,
      p_luggage_capacity: null,
      p_models: null,
      p_pricing_type: null,
      p_display_order: null,
      p_is_active: null,
      p_city_availability: null,
    };
  } else {
    if (
      (parsed.data.action === "create" && request.method !== "POST") ||
      (parsed.data.action === "update" && request.method !== "PATCH")
    ) {
      return adminError("invalid_request", "The category action does not match the method.", 400);
    }
    rpcArgs = categoryRpcArgs(
      authorization.user.id,
      parsed.data.action,
      parsed.data.action === "update" ? parsed.data.id : null,
      parsed.data.category,
    );
  }

  const { data, error } = await database.rpc("admin_manage_vehicle_category", rpcArgs);
  if (error) return categoryMutationError(error);
  return json({ category: data }, parsed.data.action === "create" ? 201 : 200);
}
