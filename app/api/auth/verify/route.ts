import { NextResponse } from "next/server";
import { consumeMagicLink } from "@/lib/replay/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  try {
    await consumeMagicLink(url.searchParams.get("token") || "");
    const destination = new URL("/contribute", process.env.APP_ORIGIN || url.origin);
    destination.searchParams.set("signIn", "success");
    return NextResponse.redirect(destination);
  } catch (error) {
    const destination = new URL("/contribute", process.env.APP_ORIGIN || url.origin);
    destination.searchParams.set("signIn", "failed");
    return NextResponse.redirect(destination);
  }
}
