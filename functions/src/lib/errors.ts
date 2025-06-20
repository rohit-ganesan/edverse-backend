import * as functions from "firebase-functions";
import * as logger from "firebase-functions/logger";
import {CallableRequest} from "firebase-functions/v2/https";

/**
 * Standard error codes used throughout the application
 */
export const ERROR_CODES = {
  UNAUTHENTICATED: "unauthenticated",
  PERMISSION_DENIED: "permission-denied",
  NOT_FOUND: "not-found",
  ALREADY_EXISTS: "already-exists",
  INVALID_ARGUMENT: "invalid-argument",
  INTERNAL: "internal",
  UNAVAILABLE: "unavailable",
} as const;

/**
 * Create a standardized HttpsError with logging
 * @param {string} code - Error code
 * @param {string} message - Error message
 * @param {any} details - Optional error details
 * @param {string} context - Optional context information
 * @return {functions.https.HttpsError} Standardized HTTPS error
 */
export function createHttpsError(
  code: keyof typeof ERROR_CODES,
  message: string,
  details?: any,
  context?: string
): functions.https.HttpsError {
  const errorCode = ERROR_CODES[code];

  // Log the error for debugging
  logger.error(`HttpsError [${errorCode}]: ${message}`, {
    code: errorCode,
    message,
    details,
    context,
  });

  return new functions.https.HttpsError(errorCode, message, details);
}

/**
 * Validate that user is authenticated
 * @param {CallableRequest} request - The callable request object
 * @return {string} User ID if authenticated
 */
export function requireAuth(request: CallableRequest): string {
  if (!request.auth?.uid) {
    throw createHttpsError(
      "UNAUTHENTICATED",
      "Authentication required",
      undefined,
      "requireAuth"
    );
  }
  return request.auth.uid;
}

/**
 * Validate that user has required role
 * @param {string} userRole - Current user's role
 * @param {string[]} allowedRoles - Array of allowed roles
 * @param {string} context - Optional context for error logging
 * @return {void} Returns nothing
 */
export function requireRole(
  userRole: string,
  allowedRoles: string[],
  context?: string
): void {
  if (!allowedRoles.includes(userRole)) {
    throw createHttpsError(
      "PERMISSION_DENIED",
      `Access denied. Required roles: ${allowedRoles.join(", ")}`,
      {userRole, allowedRoles},
      context
    );
  }
}

/**
 * Handle and standardize errors from try/catch blocks
 * @param {any} error - The caught error
 * @param {string} context - Context where error occurred
 * @param {string} fallbackMessage - Fallback error message
 * @throws {functions.https.HttpsError} Always throws an error
 */
export function handleError(
  error: any,
  context: string,
  fallbackMessage = "An unexpected error occurred"
): never {
  // If it's already an HttpsError, re-throw it
  if (error instanceof functions.https.HttpsError) {
    throw error;
  }

  // Log the original error
  logger.error(`Error in ${context}:`, error);

  // Create a standardized error
  throw createHttpsError(
    "INTERNAL",
    fallbackMessage,
    undefined,
    context
  );
}
