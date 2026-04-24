import { randomUUID, createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { existsSync, mkdirSync, readFileSync, unlinkSync } from "fs";
import path from "path";
import { appConfig } from "@/lib/app-config";
import type { LessonTrackId } from "@/lib/lesson-flows";
import type { Role } from "@/lib/system-prompt";
import { dbPath as sqliteDbPath, getDb } from "@/lib/database";

export type ChildTheme = "girl" | "boy" | "neutral";
export type CaregiverRole = Extract<Role, "parent" | "lecturer">;

export type StoredMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

export type LessonProgress = {
  lessonId: LessonTrackId;
  completedStepIndexes: number[];
  lastStepIndex: number;
  updatedAt: string;
};

export type ProgressEvent = {
  type: "chat" | "step-completed" | "lesson-selected";
  role: Role;
  lessonId: LessonTrackId;
  stepTitle: string;
  note: string;
  createdAt: string;
};

export type LearnerProfile = {
  id: string;
  name: string;
  childTheme: ChildTheme;
  caregiverAccess?: {
    parentPinHash: string | null;
    lecturerPinHash: string | null;
  };
  lastRole: Role;
  activeLessonId: LessonTrackId;
  lastUpdatedAt: string;
  lessonProgress: Record<LessonTrackId, LessonProgress>;
  conversationHistory: StoredMessage[];
  progressEvents: ProgressEvent[];
};

export type CaregiverUser = {
  id: string;
  name: string;
  email: string;
  role: CaregiverRole;
  passwordHash: string;
  allowedProfileIds: string[];
  createdAt: string;
  lastLoginAt: string | null;
};

export type AuthSession = {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
};

export type ProgressStore = {
  selectedProfileId: string;
  profiles: LearnerProfile[];
  users: CaregiverUser[];
  sessions: AuthSession[];
};

type LegacyStore = {
  selectedProfileId?: string;
  profiles?: LearnerProfile[];
  users?: CaregiverUser[];
  sessions?: AuthSession[];
  childTheme?: ChildTheme;
  lastRole?: Role;
  activeLessonId?: LessonTrackId;
  lastUpdatedAt?: string;
  lessonProgress?: Record<LessonTrackId, LessonProgress>;
  conversationHistory?: StoredMessage[];
  progressEvents?: ProgressEvent[];
};

const dataDir = path.join(process.cwd(), "data");
const legacyJsonPath = path.join(dataDir, "learning-bridge-store.json");
const lessonIds: LessonTrackId[] = ["communication", "sales", "work-readiness"];
const usingMemoryStore = appConfig.storageMode === "memory";
let initialized = false;
let memoryStore: ProgressStore | null = null;

function createEmptyLessonProgress() {
  const now = new Date().toISOString();
  return {
    communication: {
      lessonId: "communication" as const,
      completedStepIndexes: [],
      lastStepIndex: 0,
      updatedAt: now,
    },
    sales: {
      lessonId: "sales" as const,
      completedStepIndexes: [],
      lastStepIndex: 0,
      updatedAt: now,
    },
    "work-readiness": {
      lessonId: "work-readiness" as const,
      completedStepIndexes: [],
      lastStepIndex: 0,
      updatedAt: now,
    },
  };
}

export function hashSecret(value: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(value, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifySecret(value: string, hash: string) {
  if (hash.startsWith("scrypt:")) {
    const [, salt, stored] = hash.split(":");
    if (!salt || !stored) {
      return false;
    }

    const derived = scryptSync(value, salt, 64);
    const storedBuffer = Buffer.from(stored, "hex");
    if (derived.length !== storedBuffer.length) {
      return false;
    }

    return timingSafeEqual(derived, storedBuffer);
  }

  return createHash("sha256").update(value).digest("hex") === hash;
}

export function createProfile(name: string): LearnerProfile {
  const now = new Date().toISOString();
  return {
    id: `learner-${randomUUID()}`,
    name,
    childTheme: "neutral",
    caregiverAccess: {
      parentPinHash: null,
      lecturerPinHash: null,
    },
    lastRole: "child",
    activeLessonId: "communication",
    lastUpdatedAt: now,
    lessonProgress: createEmptyLessonProgress(),
    conversationHistory: [],
    progressEvents: [],
  };
}

export function createCaregiverUser(
  name: string,
  email: string,
  password: string,
  role: CaregiverRole,
  allowedProfileIds: string[],
): CaregiverUser {
  const now = new Date().toISOString();
  return {
    id: `user-${randomUUID()}`,
    name,
    email: email.trim().toLowerCase(),
    role,
    passwordHash: hashSecret(password),
    allowedProfileIds,
    createdAt: now,
    lastLoginAt: null,
  };
}

export function createSession(userId: string): AuthSession {
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 1000 * 60 * 60 * 24 * 7);
  return {
    id: `session-${randomUUID()}`,
    userId,
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
}

const defaultStore = (): ProgressStore => {
  const profile = createProfile("Learner One");
  return {
    selectedProfileId: profile.id,
    profiles: [profile],
    users: [],
    sessions: [],
  };
};

function normalizeStore(store: ProgressStore): ProgressStore {
  return {
    ...store,
    users: Array.isArray(store.users) ? store.users : [],
    sessions: Array.isArray(store.sessions) ? store.sessions : [],
    profiles: store.profiles.map((profile) => ({
      ...profile,
      caregiverAccess: profile.caregiverAccess ?? {
        parentPinHash: null,
        lecturerPinHash: null,
      },
      lessonProgress: {
        ...createEmptyLessonProgress(),
        ...profile.lessonProgress,
      },
      conversationHistory: Array.isArray(profile.conversationHistory) ? profile.conversationHistory : [],
      progressEvents: Array.isArray(profile.progressEvents) ? profile.progressEvents : [],
    })),
  };
}

function legacyToStore(legacy: LegacyStore): ProgressStore {
  if (Array.isArray(legacy.profiles)) {
    return normalizeStore({
      selectedProfileId: legacy.selectedProfileId || legacy.profiles[0]?.id || createProfile("Learner One").id,
      profiles: legacy.profiles,
      users: legacy.users ?? [],
      sessions: legacy.sessions ?? [],
    });
  }

  const profile = createProfile("Learner One");
  return {
    selectedProfileId: profile.id,
    profiles: [
      {
        ...profile,
        childTheme: legacy.childTheme ?? profile.childTheme,
        lastRole: legacy.lastRole ?? profile.lastRole,
        activeLessonId: legacy.activeLessonId ?? profile.activeLessonId,
        lastUpdatedAt: legacy.lastUpdatedAt ?? profile.lastUpdatedAt,
        lessonProgress: {
          ...createEmptyLessonProgress(),
          ...(legacy.lessonProgress ?? {}),
        },
        conversationHistory: legacy.conversationHistory ?? [],
        progressEvents: legacy.progressEvents ?? [],
      },
    ],
    users: [],
    sessions: [],
  };
}

function ensureInitialized() {
  if (initialized) {
    return;
  }

  if (usingMemoryStore) {
    if (!memoryStore) {
      memoryStore = defaultStore();
    }

    initialized = true;
    return;
  }

  mkdirSync(dataDir, { recursive: true });
  const db = getDb();
  const hasProfiles =
    (db.prepare("SELECT COUNT(*) as count FROM learner_profiles").get() as { count: number }).count > 0;

  if (hasProfiles) {
    initialized = true;
    return;
  }

  let initialStore = defaultStore();

  if (existsSync(legacyJsonPath)) {
    const legacyRaw = readFileSync(legacyJsonPath, "utf8");
    initialStore = legacyToStore(JSON.parse(legacyRaw) as LegacyStore);
  }

  persistStore(initialStore);

  if (existsSync(legacyJsonPath)) {
    unlinkSync(legacyJsonPath);
  }

  initialized = true;
}

function persistStore(store: ProgressStore) {
  const db = getDb();
  const tx = db.transaction((nextStore: ProgressStore) => {
    db.prepare("DELETE FROM app_state").run();
    db.prepare("DELETE FROM learner_profiles").run();
    db.prepare("DELETE FROM lesson_progress").run();
    db.prepare("DELETE FROM conversation_history").run();
    db.prepare("DELETE FROM progress_events").run();
    db.prepare("DELETE FROM users").run();
    db.prepare("DELETE FROM user_profile_access").run();
    db.prepare("DELETE FROM sessions").run();

    db.prepare("INSERT INTO app_state (key, value) VALUES (?, ?)").run(
      "selectedProfileId",
      nextStore.selectedProfileId,
    );

    const insertProfile = db.prepare(`
      INSERT INTO learner_profiles (
        id, name, child_theme, last_role, active_lesson_id, last_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertLessonProgress = db.prepare(`
      INSERT INTO lesson_progress (
        profile_id, lesson_id, completed_step_indexes, last_step_index, updated_at
      ) VALUES (?, ?, ?, ?, ?)
    `);
    const insertConversation = db.prepare(`
      INSERT INTO conversation_history (profile_id, role, content, created_at)
      VALUES (?, ?, ?, ?)
    `);
    const insertEvent = db.prepare(`
      INSERT INTO progress_events (
        profile_id, type, role, lesson_id, step_title, note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insertUser = db.prepare(`
      INSERT INTO users (
        id, name, email, role, password_hash, created_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insertAccess = db.prepare(`
      INSERT INTO user_profile_access (user_id, profile_id) VALUES (?, ?)
    `);
    const insertSession = db.prepare(`
      INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)
    `);

    for (const profile of nextStore.profiles) {
      insertProfile.run(
        profile.id,
        profile.name,
        profile.childTheme,
        profile.lastRole,
        profile.activeLessonId,
        profile.lastUpdatedAt,
      );

      for (const lessonId of lessonIds) {
        const progress = profile.lessonProgress[lessonId];
        insertLessonProgress.run(
          profile.id,
          lessonId,
          JSON.stringify(progress.completedStepIndexes),
          progress.lastStepIndex,
          progress.updatedAt,
        );
      }

      for (const message of profile.conversationHistory) {
        insertConversation.run(profile.id, message.role, message.content, message.createdAt);
      }

      for (const event of profile.progressEvents) {
        insertEvent.run(
          profile.id,
          event.type,
          event.role,
          event.lessonId,
          event.stepTitle,
          event.note,
          event.createdAt,
        );
      }
    }

    for (const user of nextStore.users) {
      insertUser.run(
        user.id,
        user.name,
        user.email,
        user.role,
        user.passwordHash,
        user.createdAt,
        user.lastLoginAt,
      );

      for (const profileId of user.allowedProfileIds) {
        insertAccess.run(user.id, profileId);
      }
    }

    for (const session of nextStore.sessions) {
      insertSession.run(session.id, session.userId, session.createdAt, session.expiresAt);
    }
  });

  tx(normalizeStore(store));
}

export async function readStore() {
  ensureInitialized();

  if (usingMemoryStore) {
    return normalizeStore(memoryStore ?? defaultStore());
  }

  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(nowIso);

  const selectedProfileRow = db
    .prepare("SELECT value FROM app_state WHERE key = ?")
    .get("selectedProfileId") as { value?: string } | undefined;

  const profileRows = db.prepare("SELECT * FROM learner_profiles ORDER BY rowid").all() as Array<{
    id: string;
    name: string;
    child_theme: ChildTheme;
    last_role: Role;
    active_lesson_id: LessonTrackId;
    last_updated_at: string;
  }>;

  const progressRows = db.prepare("SELECT * FROM lesson_progress").all() as Array<{
    profile_id: string;
    lesson_id: LessonTrackId;
    completed_step_indexes: string;
    last_step_index: number;
    updated_at: string;
  }>;

  const conversationRows = db
    .prepare("SELECT * FROM conversation_history ORDER BY id")
    .all() as Array<{ profile_id: string; role: "user" | "assistant"; content: string; created_at: string }>;

  const eventRows = db.prepare("SELECT * FROM progress_events ORDER BY id").all() as Array<{
    profile_id: string;
    type: ProgressEvent["type"];
    role: Role;
    lesson_id: LessonTrackId;
    step_title: string;
    note: string;
    created_at: string;
  }>;

  const userRows = db.prepare("SELECT * FROM users ORDER BY rowid").all() as Array<{
    id: string;
    name: string;
    email: string;
    role: CaregiverRole;
    password_hash: string;
    created_at: string;
    last_login_at: string | null;
  }>;

  const accessRows = db.prepare("SELECT * FROM user_profile_access").all() as Array<{
    user_id: string;
    profile_id: string;
  }>;

  const sessionRows = db.prepare("SELECT * FROM sessions ORDER BY rowid").all() as Array<{
    id: string;
    user_id: string;
    created_at: string;
    expires_at: string;
  }>;

  const profiles: LearnerProfile[] = profileRows.map((row) => {
    const lessonProgress = Object.fromEntries(
      lessonIds.map((lessonId) => {
        const progress = progressRows.find(
          (item) => item.profile_id === row.id && item.lesson_id === lessonId,
        );
        return [
          lessonId,
          progress
            ? {
                lessonId,
                completedStepIndexes: JSON.parse(progress.completed_step_indexes) as number[],
                lastStepIndex: progress.last_step_index,
                updatedAt: progress.updated_at,
              }
            : createEmptyLessonProgress()[lessonId],
        ];
      }),
    ) as Record<LessonTrackId, LessonProgress>;

    return {
      id: row.id,
      name: row.name,
      childTheme: row.child_theme,
      caregiverAccess: {
        parentPinHash: null,
        lecturerPinHash: null,
      },
      lastRole: row.last_role,
      activeLessonId: row.active_lesson_id,
      lastUpdatedAt: row.last_updated_at,
      lessonProgress,
      conversationHistory: conversationRows
        .filter((item) => item.profile_id === row.id)
        .map((item) => ({
          role: item.role,
          content: item.content,
          createdAt: item.created_at,
        })),
      progressEvents: eventRows
        .filter((item) => item.profile_id === row.id)
        .map((item) => ({
          type: item.type,
          role: item.role,
          lessonId: item.lesson_id,
          stepTitle: item.step_title,
          note: item.note,
          createdAt: item.created_at,
        })),
    };
  });

  const users: CaregiverUser[] = userRows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    passwordHash: row.password_hash,
    allowedProfileIds: accessRows.filter((item) => item.user_id === row.id).map((item) => item.profile_id),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  }));

  const sessions: AuthSession[] = sessionRows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));

  return normalizeStore({
    selectedProfileId: selectedProfileRow?.value || profiles[0]?.id || defaultStore().selectedProfileId,
    profiles: profiles.length ? profiles : defaultStore().profiles,
    users,
    sessions,
  });
}

export async function writeStore(store: ProgressStore) {
  ensureInitialized();

  if (usingMemoryStore) {
    memoryStore = normalizeStore(store);
    return;
  }

  persistStore(store);
}

export async function updateStore(
  updater: (store: ProgressStore) => ProgressStore | Promise<ProgressStore>,
) {
  const current = await readStore();
  const next = await updater(current);
  await writeStore(next);
  return next;
}

export function getSelectedProfile(store: ProgressStore) {
  return store.profiles.find((profile) => profile.id === store.selectedProfileId) ?? store.profiles[0];
}

export function getUserByEmail(store: ProgressStore, email: string) {
  return store.users.find((user) => user.email === email.trim().toLowerCase()) ?? null;
}

export function getUserBySessionId(store: ProgressStore, sessionId: string | undefined) {
  if (!sessionId) {
    return null;
  }

  const session = store.sessions.find((item) => item.id === sessionId);
  if (!session) {
    return null;
  }

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    return null;
  }

  return store.users.find((user) => user.id === session.userId) ?? null;
}

export function userCanAccessProfile(user: CaregiverUser | null, profileId: string, role: Role) {
  if (role === "child") {
    return true;
  }

  if (!user) {
    return false;
  }

  return user.role === role && user.allowedProfileIds.includes(profileId);
}

export function updateSelectedProfile(
  store: ProgressStore,
  updater: (profile: LearnerProfile) => LearnerProfile,
) {
  const selectedProfile = getSelectedProfile(store);
  return {
    ...store,
    selectedProfileId: selectedProfile.id,
    profiles: store.profiles.map((profile) =>
      profile.id === selectedProfile.id ? updater(profile) : profile,
    ),
  };
}

const effectiveDbPath = usingMemoryStore ? "memory" : sqliteDbPath;

export { effectiveDbPath as dbPath };
