import { createFileRoute } from "@tanstack/react-router";

import { createServerDatabaseForRequest, rejectCrossOriginRequest } from "@/lib/booking-api";
import { handleAdminBookings } from "@/lib/admin-api";

function internalError(): Response {
  return Response.json(
    { error: { code: "internal_server_error", message: "The request could not be completed." } },
    { status: 500, headers: { "cache-control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/v1/admin/bookings")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const originError = rejectCrossOriginRequest(request);
        if (originError) return originError;
        try {
          return await handleAdminBookings(request, createServerDatabaseForRequest());
        } catch {
          return internalError();
        }
      },
    },
  },
});
