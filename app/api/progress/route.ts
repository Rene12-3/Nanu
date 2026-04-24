import { cookies } from "next/headers";
import { getLessonTrack, lessonTracks, type LessonTrackId } from "@/lib/lesson-flows";
import { appConfig } from "@/lib/app-config";
import {
  createProfile,
  getSelectedProfile,
  getUserBySessionId,
  readStore,
  updateSelectedProfile,
  updateStore,
  userCanAccessProfile,
  type ChildTheme,
  type LearnerProfile,
  type ProgressEvent,
  type ProgressStore,
} from "@/lib/progress-store";
import type { Role } from "@/lib/system-prompt";

type ProgressRequestBody = {
  action: "complete-step" | "select-lesson" | "set-child-theme" | "create-profile" | "select-profile";
  role: Role;
  lessonId?: LessonTrackId;
  stepIndex?: number;
  childTheme?: ChildTheme;
  profileId?: string;
  profileName?: string;
};

function buildProgressSummary(
  store: ProgressStore,
  profile: LearnerProfile = getSelectedProfile(store),
  authUser = getUserBySessionId(store, undefined),
) {
  const lessonSummaries = lessonTracks.map((track) => {
    const progress = profile.lessonProgress[track.id];
    return {
      lessonId: track.id,
      lessonLabel: track.label,
      completedCount: progress.completedStepIndexes.length,
      totalSteps: track.steps.length,
      completedStepIndexes: progress.completedStepIndexes,
      lastStepIndex: progress.lastStepIndex,
      updatedAt: progress.updatedAt,
      progressLabel: `${progress.completedStepIndexes.length}/${track.steps.length} steps done`,
    };
  });

  return {
    selectedProfileId: store.selectedProfileId,
    profiles: store.profiles.map((item) => ({
      id: item.id,
      name: item.name,
      childTheme: item.childTheme,
      lastUpdatedAt: item.lastUpdatedAt,
    })),
    profileName: profile.name,
    childTheme: profile.childTheme,
    lastRole: profile.lastRole,
    activeLessonId: profile.activeLessonId,
    lastUpdatedAt: profile.lastUpdatedAt,
    lessonSummaries,
    recentEvents: profile.progressEvents.slice(-6).reverse(),
    recentMessages: profile.conversationHistory.slice(-6),
    totals: {
      completedSteps: lessonSummaries.reduce((sum, lesson) => sum + lesson.completedCount, 0),
      totalLessons: lessonSummaries.length,
      totalMessages: profile.conversationHistory.length,
    },
    auth: authUser
      ? {
          isSignedIn: true,
          user: {
            id: authUser.id,
            name: authUser.name,
            email: authUser.email,
            role: authUser.role,
            allowedProfileIds: authUser.allowedProfileIds,
          },
        }
      : {
          isSignedIn: false,
          user: null,
        },
  };
}

async function getRequestAuthUser() {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(appConfig.cookieName)?.value;
  const store = await readStore();
  return {
    store,
    user: getUserBySessionId(store, sessionId),
  };
}

function ensureRoleAccess(role: Role, profileId: string, authUser: ReturnType<typeof getUserBySessionId>) {
  if (role === "child") {
    return null;
  }

  if (!authUser || !userCanAccessProfile(authUser, profileId, role)) {
    return Response.json({ error: "You are not authorized for this learner profile." }, { status: 403 });
  }

  return null;
}

export async function GET() {
  const { store, user } = await getRequestAuthUser();
  return Response.json(buildProgressSummary(store, getSelectedProfile(store), user));
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ProgressRequestBody;
    const cookieStore = await cookies();
    const sessionId = cookieStore.get(appConfig.cookieName)?.value;

    const nextStore = await updateStore((store) => {
      const authUser = getUserBySessionId(store, sessionId);

      if (body.action === "create-profile") {
        const profile = createProfile(body.profileName?.trim() || `Learner ${store.profiles.length + 1}`);
        return {
          ...store,
          selectedProfileId: profile.id,
          profiles: [...store.profiles, profile],
        };
      }

      if (body.action === "select-profile" && body.profileId) {
        const profileExists = store.profiles.some((profile) => profile.id === body.profileId);
        const denied = profileExists ? ensureRoleAccess(body.role, body.profileId, authUser) : null;
        if (denied) {
          throw new Error("FORBIDDEN");
        }

        return profileExists
          ? {
              ...store,
              selectedProfileId: body.profileId,
            }
          : store;
      }

      const selectedProfile = getSelectedProfile(store);
      const lessonId = body.lessonId ?? selectedProfile.activeLessonId;
      const denied = ensureRoleAccess(body.role, selectedProfile.id, authUser);
      if (denied) {
        throw new Error("FORBIDDEN");
      }

      const now = new Date().toISOString();
      const lesson = getLessonTrack(lessonId);
      const progress = selectedProfile.lessonProgress[lessonId];
      const nextEvents = [...selectedProfile.progressEvents];

      if (body.action === "set-child-theme" && body.childTheme) {
        return updateSelectedProfile(store, (profile) => ({
          ...profile,
          childTheme: body.childTheme!,
          lastRole: body.role,
          lastUpdatedAt: now,
        }));
      }

      if (body.action === "select-lesson") {
        const event: ProgressEvent = {
          type: "lesson-selected",
          role: body.role,
          lessonId,
          stepTitle: lesson.steps[progress.lastStepIndex]?.title ?? lesson.steps[0].title,
          note: `Opened the ${lesson.label} lesson.`,
          createdAt: now,
        };

        nextEvents.push(event);

        return updateSelectedProfile(store, (profile) => ({
          ...profile,
          lastRole: body.role,
          activeLessonId: lessonId,
          lastUpdatedAt: now,
          progressEvents: nextEvents.slice(-40),
          lessonProgress: {
            ...profile.lessonProgress,
            [lessonId]: {
              ...progress,
              updatedAt: now,
            },
          },
        }));
      }

      if (body.action === "complete-step" && typeof body.stepIndex === "number") {
        const nextCompletedStepIndexes = progress.completedStepIndexes.includes(body.stepIndex)
          ? progress.completedStepIndexes
          : [...progress.completedStepIndexes, body.stepIndex].sort((a, b) => a - b);

        const event: ProgressEvent = {
          type: "step-completed",
          role: body.role,
          lessonId,
          stepTitle: lesson.steps[body.stepIndex]?.title ?? "Lesson step",
          note: `Completed step ${body.stepIndex + 1} in ${lesson.label}.`,
          createdAt: now,
        };

        nextEvents.push(event);

        return updateSelectedProfile(store, (profile) => ({
          ...profile,
          lastRole: body.role,
          activeLessonId: lessonId,
          lastUpdatedAt: now,
          progressEvents: nextEvents.slice(-40),
          lessonProgress: {
            ...profile.lessonProgress,
            [lessonId]: {
              ...progress,
              completedStepIndexes: nextCompletedStepIndexes,
              lastStepIndex: body.stepIndex!,
              updatedAt: now,
            },
          },
        }));
      }

      return store;
    });

    const authUser = getUserBySessionId(nextStore, sessionId);
    return Response.json(buildProgressSummary(nextStore, getSelectedProfile(nextStore), authUser));
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return Response.json({ error: "You are not authorized for this learner profile." }, { status: 403 });
    }

    const message = error instanceof Error ? error.message : "Unable to update progress.";
    return Response.json({ error: message }, { status: 500 });
  }
}
