import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "./firebase";

export type CloudVoiceStyle = "estrategista" | "persuasiva" | "acolhedora";

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  preferredVoiceStyle: CloudVoiceStyle;
}

export interface SavedMarketingGeneration {
  id: string;
  ownerId: string;
  toolId: string;
  toolTitle: string;
  promptSummary: string;
  resultText: string;
  createdAtIso: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_TOOL_REGEX = /^[a-z0-9_-]{1,64}$/;

function clampText(value: string, maxLen: number, fallback: string): string {
  const clean = value.trim();
  if (!clean) return fallback;
  return clean.length > maxLen ? clean.slice(0, maxLen) : clean;
}

function normalizeVoiceStyle(val: unknown): CloudVoiceStyle {
  if (val === "persuasiva" || val === "acolhedora") return val;
  return "estrategista";
}

/**
 * Ensures the signed-in Firebase user's profile document exists in /users/{uid},
 * strictly matching firebase-blueprint.json boundaries and server timestamps.
 */
export async function syncUserProfileToFirestore(params: {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string | null;
}): Promise<CloudUserProfile | null> {
  if (!VALID_ID_REGEX.test(params.uid)) return null;
  const docPath = `users/${params.uid}`;
  const ref = doc(db, "users", params.uid);

  const safeDisplayName = clampText(params.displayName, 120, "Usuário Samara IA");
  const safeEmail = clampText(params.email, 160, "");
  const safePhoto = params.photoURL ? clampText(params.photoURL, 500, "") : "";

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const createPayload: Record<string, unknown> = {
        uid: params.uid,
        displayName: safeDisplayName,
        email: safeEmail,
        preferredVoiceStyle: "estrategista" as CloudVoiceStyle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safePhoto) {
        createPayload.photoURL = safePhoto;
      }
      await setDoc(ref, createPayload);
      return {
        uid: params.uid,
        displayName: safeDisplayName,
        email: safeEmail,
        photoURL: safePhoto || undefined,
        preferredVoiceStyle: "estrategista",
      };
    }

    const existingData = snap.data();
    const voiceStyle = normalizeVoiceStyle(existingData.preferredVoiceStyle);

    // Avoid unnecessary no-op writes if profile metadata did not change
    const needsUpdate =
      existingData.displayName !== safeDisplayName ||
      (safePhoto && existingData.photoURL !== safePhoto);

    if (needsUpdate) {
      const updatePayload: Record<string, unknown> = {
        displayName: safeDisplayName,
        preferredVoiceStyle: voiceStyle,
        updatedAt: serverTimestamp(),
      };
      if (safePhoto) {
        updatePayload.photoURL = safePhoto;
      }
      await updateDoc(ref, updatePayload);
    }

    return {
      uid: params.uid,
      displayName: safeDisplayName,
      email: safeEmail,
      photoURL: (safePhoto || (existingData.photoURL as string | undefined)) || undefined,
      preferredVoiceStyle: voiceStyle,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function saveGenerationToFirestore(params: {
  uid: string;
  toolId: string;
  toolTitle: string;
  promptSummary: string;
  resultText: string;
}): Promise<SavedMarketingGeneration> {
  if (!VALID_ID_REGEX.test(params.uid)) {
    throw new Error("Identificador de usuário inválido.");
  }

  const genId = `gen_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const safeToolId = VALID_TOOL_REGEX.test(params.toolId) ? params.toolId : "ferramenta";
  const safeToolTitle = clampText(params.toolTitle, 120, "Ferramenta de Marketing");
  const safeSummary = clampText(params.promptSummary, 400, "Conteúdo gerado com Samara IA");
  const safeResult = clampText(params.resultText, 12000, "Resultado gerado.");

  const docPath = `users/${params.uid}/savedGenerations/${genId}`;
  const ref = doc(db, "users", params.uid, "savedGenerations", genId);

  try {
    await setDoc(ref, {
      id: genId,
      ownerId: params.uid,
      toolId: safeToolId,
      toolTitle: safeToolTitle,
      promptSummary: safeSummary,
      resultText: safeResult,
      createdAt: serverTimestamp(),
    });

    return {
      id: genId,
      ownerId: params.uid,
      toolId: safeToolId,
      toolTitle: safeToolTitle,
      promptSummary: safeSummary,
      resultText: safeResult,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function listSavedGenerationsFromFirestore(
  uid: string
): Promise<SavedMarketingGeneration[]> {
  if (!VALID_ID_REGEX.test(uid)) return [];
  const colPath = `users/${uid}/savedGenerations`;
  try {
    const q = query(
      collection(db, "users", uid, "savedGenerations"),
      where("ownerId", "==", uid),
      orderBy("createdAt", "desc"),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const createdTs = data.createdAt as Timestamp | undefined;
      return {
        id: String(data.id || docSnap.id),
        ownerId: String(data.ownerId || uid),
        toolId: String(data.toolId || ""),
        toolTitle: String(data.toolTitle || ""),
        promptSummary: String(data.promptSummary || ""),
        resultText: String(data.resultText || ""),
        createdAtIso: createdTs?.toDate ? createdTs.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteSavedGenerationFromFirestore(
  uid: string,
  generationId: string
): Promise<void> {
  if (!VALID_ID_REGEX.test(uid) || !VALID_ID_REGEX.test(generationId)) return;
  const docPath = `users/${uid}/savedGenerations/${generationId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "savedGenerations", generationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
