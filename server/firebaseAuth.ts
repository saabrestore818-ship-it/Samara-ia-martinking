import fs from "fs";
import path from "path";
import { getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

interface FirebaseAppletConfig {
  projectId?: string;
}

let cachedAdminApp: App | null | undefined;

function getFirebaseProjectId(): string | null {
  try {
    const configPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (!fs.existsSync(configPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(configPath, "utf-8")) as FirebaseAppletConfig;
    const projectId = parsed.projectId?.trim();
    if (!projectId || projectId === "remixed-project-id") {
      return null;
    }
    return projectId;
  } catch {
    return null;
  }
}

function getFirebaseAdminApp(): App | null {
  if (cachedAdminApp !== undefined) return cachedAdminApp;
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    cachedAdminApp = null;
    return null;
  }
  try {
    cachedAdminApp = getApps().length ? getApp() : initializeApp({ projectId });
    return cachedAdminApp;
  } catch (err) {
    console.error("[FirebaseAuth] Failed to initialize token verifier:", err);
    cachedAdminApp = null;
    return null;
  }
}

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

/**
 * Cryptographically verifies a Firebase Auth ID token using Google's public JWKS.
 * Does NOT require IAM roles or service account keys and works on Starter Tier projects.
 */
export async function verifyFirebaseIdToken(
  token: string
): Promise<VerifiedFirebaseIdentity | null> {
  const app = getFirebaseAdminApp();
  if (!app) return null;

  try {
    const decoded = await getAuth(app).verifyIdToken(token);
    if (!decoded.uid || !decoded.email) {
      return null;
    }
    return {
      uid: decoded.uid,
      email: decoded.email.trim().toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      name:
        (typeof decoded.name === "string" && decoded.name.trim()) ||
        decoded.email.split("@")[0] ||
        "Usuário",
    };
  } catch {
    return null;
  }
}
