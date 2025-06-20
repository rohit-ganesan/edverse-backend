import * as admin from "firebase-admin";

/**
 * Initialize Firebase Admin SDK
 * This should be called once at the start of the application
 */
if (!admin.apps.length) {
  admin.initializeApp();
}

/**
 * Firestore database instance
 */
export const db = admin.firestore();

/**
 * Firebase Auth instance
 */
export const auth = admin.auth();

/**
 * Firebase Storage instance
 */
export const storage = admin.storage();
