import { Prisma } from "@resplayer/database";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown
): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status }
  );
}

export async function parseJsonBody<T>(
  request: Request,
  schema: ZodType<T>
): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON");
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Request validation failed",
      parsed.error.flatten()
    );
  }
  return parsed.data;
}

export function handleRouteError(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return jsonError(error.status, error.code, error.message, error.details);
  }

  if (error instanceof ZodError) {
    return jsonError(
      400,
      "VALIDATION_ERROR",
      "Request validation failed",
      error.flatten()
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return jsonError(
          409,
          "CONFLICT",
          "A record with that unique value already exists",
          error.meta
        );
      case "P2025":
        return jsonError(404, "NOT_FOUND", "Requested resource was not found");
      case "P2003":
        return jsonError(
          400,
          "INVALID_REFERENCE",
          "Referenced resource does not exist"
        );
      case "P2023":
        return jsonError(400, "INVALID_ID", "Invalid identifier format");
      default:
        break;
    }
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return jsonError(
      400,
      "DATABASE_VALIDATION_ERROR",
      "Invalid database query parameters"
    );
  }

  console.error("[api] Unhandled route error:", error);
  return jsonError(500, "INTERNAL_ERROR", "An unexpected error occurred");
}
