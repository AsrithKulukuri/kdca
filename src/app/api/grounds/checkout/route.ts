import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PendingGroundCheckout } from "@/lib/groundConfig";
import { getCheckoutSession } from "@/lib/groundServer";
import { verifyServerToken } from "@/lib/serverToken";

const GROUND_CHECKOUT_COOKIE = "kdca_ground_checkout";

// GET /api/grounds/checkout?checkoutId=xxx — fetch verified pending checkout details
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const checkoutId = searchParams.get("checkoutId");

    if (!checkoutId) {
      return NextResponse.json({ error: "checkoutId is required." }, { status: 400 });
    }

    const cookieStore = await cookies();
    const fallbackCheckout = verifyServerToken<PendingGroundCheckout>(
      cookieStore.get(GROUND_CHECKOUT_COOKIE)?.value
    );

    const session = await getCheckoutSession(checkoutId, fallbackCheckout);
    if (!session) {
      return NextResponse.json(
        { error: "Checkout session not found or expired. Please start a new booking." },
        { status: 404 }
      );
    }

    return NextResponse.json(session);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load checkout session.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
