import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function apiErrorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json(
      { error: error.message, code: error.code, details: error.details },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return Response.json(
      { error: "The request is invalid.", code: "invalid_request", details: error.flatten() },
      { status: 400 },
    );
  }
  console.error(error);
  return Response.json({ error: "Internal server error.", code: "internal_error" }, { status: 500 });
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const requestUrl = new URL(request.url);
  const allowedOrigin = process.env.APP_ORIGIN || requestUrl.origin;
  if (origin !== allowedOrigin) throw new ApiError(403, "Cross-origin mutation rejected.", "invalid_origin");
}

export async function jsonBody(request: Request, maxBytes = 256 * 1024): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > maxBytes) throw new ApiError(413, "Request body is too large.", "body_too_large");
  const body = await request.text();
  if (Buffer.byteLength(body) > maxBytes) throw new ApiError(413, "Request body is too large.", "body_too_large");
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    throw new ApiError(400, "Request body must be valid JSON.", "invalid_json");
  }
}
