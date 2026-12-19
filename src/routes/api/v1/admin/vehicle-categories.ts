import { createFileRoute } from "@tanstack/react-router";

import { createServerDatabaseForRequest, rejectCrossOriginRequest } from "@/lib/booking-api";
import { handleAdminVehicleCategories } from "@/lib/admin-api";

function internalError(): Response {
  return Response.json(
    { error: { code: "internal_server_error", message: "The request could not be completed." } },
    { status: 500, headers: { "cache-control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/v1/admin/vehicle-categories")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const originError = rejectCrossOriginRequest(request);
        if (originError) return originError;
        try {
          return await handleAdminVehicleCategories(request, createServerDatabaseForRequest());
        } catch {
          return internalError();
        }
      },
      POST: async ({ request }) => {
        const originError = rejectCrossOriginRequest(request);
        if (originError) return originError;
        try {
          return await handleAdminVehicleCategories(request, createServerDatabaseForRequest());
        } catch {
          return internalError();
        }
      },
      PATCH: async ({ request }) => {
        const originError = rejectCrossOriginRequest(request);
        if (originError) return originError;
        try {
          return await handleAdminVehicleCategories(request, createServerDatabaseForRequest());
        } catch {
          return internalError();
        }
      },
      DELETE: async ({ request }) => {
        const originError = rejectCrossOriginRequest(request);
        if (originError) return originError;
        try {
          return await handleAdminVehicleCategories(request, createServerDatabaseForRequest());
        } catch {
          return internalError();
        }
      },
    },
  },
});
