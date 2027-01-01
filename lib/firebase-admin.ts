import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

function getAdminApp(): App {
  if (getApps().length) {
    return getApps()[0];
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) {
    throw new Error('Firebase Admin is not configured: FIREBASE_SERVICE_ACCOUNT_JSON is required.');
  }

  let serviceAccount: {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };

  try {
    serviceAccount = JSON.parse(serviceAccountJson);
  } catch {
    throw new Error('Firebase Admin configuration is invalid: FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.');
  }

  if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('Firebase Admin configuration is incomplete: service account project_id, client_email and private_key are required.');
  }

  const expectedProjectId = process.env.FIREBASE_PROJECT_ID;
  if (expectedProjectId && expectedProjectId !== serviceAccount.project_id) {
    throw new Error('Firebase Admin configuration mismatch: FIREBASE_PROJECT_ID does not match the service account project.');
  }

  return initializeApp({
    credential: cert(serviceAccount as Parameters<typeof cert>[0]),
    projectId: serviceAccount.project_id,
  });
}

const app = getAdminApp();
export const adminDb = getFirestore(app);
export const adminAuth = getAuth(app);
