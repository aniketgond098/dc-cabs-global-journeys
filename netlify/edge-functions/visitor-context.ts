type EdgeContext = {
  geo?: { country?: { code?: string } };
};

export default async function visitorContext(_request: Request, context: EdgeContext) {
  const countryCode = context.geo?.country?.code?.toUpperCase() ?? null;
  return new Response(JSON.stringify({ countryCode }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export const config = { path: "/api/v1/visitor-context" };
