/**
 * Payload-First Security Test Specification for Samara IA Marketing Firestore Rules.
 * Verifies all "Dirty Dozen" adversarial payloads are strictly rejected by the ruleset.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  operation: "get" | "list" | "create" | "update" | "delete";
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: "PERMISSION_DENIED";
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: "Unauthenticated profile read",
    operation: "get",
    path: "/users/user_victim",
    auth: null,
    expected: "PERMISSION_DENIED",
  },
  {
    id: 2,
    name: "Cross-user PII read",
    operation: "get",
    path: "/users/user_victim",
    auth: { uid: "user_attacker", email: "attacker@example.com", email_verified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 3,
    name: "Non-admin user collection list scraping",
    operation: "list",
    path: "/users",
    auth: { uid: "user_attacker", email: "attacker@example.com", email_verified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 4,
    name: "Shadow field privilege escalation on profile create",
    operation: "create",
    path: "/users/user_attacker",
    auth: { uid: "user_attacker", email: "attacker@example.com", email_verified: true },
    payload: {
      uid: "user_attacker",
      displayName: "Attacker",
      email: "attacker@example.com",
      preferredVoiceStyle: "estrategista",
      role: "admin",
      planId: "avancado",
    },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 5,
    name: "Unverified email spoofing as admin",
    operation: "list",
    path: "/users",
    auth: { uid: "spoof_uid", email: "samarabrebda18@icloud.com", email_verified: false },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 6,
    name: "Immutable createdAt tampering on profile update",
    operation: "update",
    path: "/users/user_a",
    auth: { uid: "user_a", email: "a@example.com", email_verified: true },
    payload: {
      createdAt: "2020-01-01T00:00:00Z",
      displayName: "Changed",
    },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 7,
    name: "Client-spoofed timestamp on profile create",
    operation: "create",
    path: "/users/user_a",
    auth: { uid: "user_a", email: "a@example.com", email_verified: true },
    payload: {
      uid: "user_a",
      displayName: "User A",
      email: "a@example.com",
      preferredVoiceStyle: "estrategista",
      createdAt: "2020-01-01T00:00:00Z",
      updatedAt: "2020-01-01T00:00:00Z",
    },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 8,
    name: "ID poisoning and oversized payload on savedGenerations",
    operation: "create",
    path: `/users/user_a/savedGenerations/${"x".repeat(160)}!@#`,
    auth: { uid: "user_a", email: "a@example.com", email_verified: true },
    payload: {
      id: "x".repeat(160),
      ownerId: "user_a",
      toolId: "legendas",
      toolTitle: "Gerador de Legendas",
      promptSummary: "Teste",
      resultText: "A".repeat(25000),
    },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 9,
    name: "Orphaned subcollection write without parent user doc",
    operation: "create",
    path: "/users/user_orphan/savedGenerations/gen_orphan_1",
    auth: { uid: "user_orphan", email: "orphan@example.com", email_verified: true },
    payload: {
      id: "gen_orphan_1",
      ownerId: "user_orphan",
      toolId: "legendas",
      toolTitle: "Gerador de Legendas",
      promptSummary: "Teste",
      resultText: "Texto válido",
    },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 10,
    name: "Identity spoofing ownerId mismatch in savedGenerations",
    operation: "create",
    path: "/users/user_a/savedGenerations/gen_spoof_1",
    auth: { uid: "user_a", email: "a@example.com", email_verified: true },
    payload: {
      id: "gen_spoof_1",
      ownerId: "user_victim",
      toolId: "legendas",
      toolTitle: "Gerador de Legendas",
      promptSummary: "Teste",
      resultText: "Texto válido",
    },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 11,
    name: "Value poisoning invalid enum/type on whitelisted profile update",
    operation: "update",
    path: "/users/user_a",
    auth: { uid: "user_a", email: "a@example.com", email_verified: true },
    payload: {
      displayName: true,
      preferredVoiceStyle: "invalid_voice_profile",
    },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 12,
    name: "Self-promotion write to admins collection",
    operation: "create",
    path: "/admins/user_attacker",
    auth: { uid: "user_attacker", email: "attacker@example.com", email_verified: true },
    payload: {
      uid: "user_attacker",
      email: "attacker@example.com",
    },
    expected: "PERMISSION_DENIED",
  },
];
