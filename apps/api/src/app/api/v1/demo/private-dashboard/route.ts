import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DEMO_SESSION_TOKEN = "demo_session_alex_2026";
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function isAuthorizedDemoRequest(request: Request): boolean {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) return false;
  const match = authHeader.trim().match(/^Bearer\s+(\S+)$/i);
  if (!match) return false;
  return match[1] === DEMO_SESSION_TOKEN;
}

export async function GET(request: Request) {
  if (!isAuthorizedDemoRequest(request)) {
    return NextResponse.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "Sign in required.",
        },
      },
      {
        status: 401,
        headers: NO_STORE_HEADERS,
      }
    );
  }

  return NextResponse.json(
    {
      account: { name: "Alex", plan: "Starter", status: "Active" },
      metrics: {
        balance: "$12,450.00",
        balanceCents: 1245000,
        monthlySpend: "$1,280.00",
        seats: 5,
      },
      billing: {
        nextInvoiceDate: "Jan 15, 2027",
        cardLast4: "4242",
        billingEmail: "alex@shopexample.com",
      },
    },
    {
      status: 200,
      headers: NO_STORE_HEADERS,
    }
  );
}
