import { cookies } from "next/headers";
import { appConfig, sessionCookieOptions } from "@/lib/app-config";
import {
  createCaregiverUser,
  createSession,
  getUserByEmail,
  getUserBySessionId,
  readStore,
  updateStore,
  verifySecret,
} from "@/lib/progress-store";
import type { CaregiverRole } from "@/lib/progress-store";

type AuthRequestBody = {
  action: "register" | "login" | "logout" | "grant-profile";
  name?: string;
  email?: string;
  password?: string;
  role?: CaregiverRole;
  profileId?: string;
};

function sessionPayload(user: ReturnType<typeof getUserBySessionId>) {
  if (!user) {
    return {
      isSignedIn: false,
      user: null,
    };
  }

  return {
    isSignedIn: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      allowedProfileIds: user.allowedProfileIds,
    },
  };
}

export async function GET() {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(appConfig.cookieName)?.value;
  const store = await readStore();
  return Response.json(sessionPayload(getUserBySessionId(store, sessionId)));
}

export async function POST(request: Request) {
  const cookieStore = await cookies();

  try {
    const body = (await request.json()) as AuthRequestBody;

    if (body.action === "logout") {
      const sessionId = cookieStore.get(appConfig.cookieName)?.value;
      await updateStore((store) => ({
        ...store,
        sessions: store.sessions.filter((session) => session.id !== sessionId),
      }));
      cookieStore.delete(appConfig.cookieName);
      return Response.json({ ok: true, ...sessionPayload(null) });
    }

    if (body.action === "register") {
      if (!body.name?.trim() || !body.email?.trim() || !body.password?.trim() || !body.role || !body.profileId) {
        return Response.json({ error: "Missing caregiver registration fields." }, { status: 400 });
      }

      const normalizedEmail = body.email.trim().toLowerCase();

      const store = await updateStore((currentStore) => {
        if (getUserByEmail(currentStore, normalizedEmail)) {
          throw new Error("EMAIL_EXISTS");
        }

        const nextUser = createCaregiverUser(
          body.name!.trim(),
          normalizedEmail,
          body.password!.trim(),
          body.role!,
          [body.profileId!],
        );

        const nextSession = createSession(nextUser.id);
        return {
          ...currentStore,
          users: [...currentStore.users, nextUser],
          sessions: [...currentStore.sessions, nextSession],
        };
      });

      const createdUser = getUserByEmail(store, normalizedEmail);
      const createdSession = store.sessions.find((session) => session.userId === createdUser?.id);

      if (createdSession) {
        cookieStore.set(appConfig.cookieName, createdSession.id, sessionCookieOptions(createdSession.expiresAt));
      }

      return Response.json(sessionPayload(createdUser ?? null));
    }

    if (body.action === "grant-profile") {
      if (!body.email?.trim() || !body.role || !body.profileId) {
        return Response.json({ error: "Missing caregiver link fields." }, { status: 400 });
      }

      const normalizedEmail = body.email.trim().toLowerCase();
      const store = await updateStore((currentStore) => {
        const existingUser = getUserByEmail(currentStore, normalizedEmail);
        if (!existingUser || existingUser.role !== body.role) {
          throw new Error("USER_NOT_FOUND");
        }

        return {
          ...currentStore,
          users: currentStore.users.map((user) =>
            user.id === existingUser.id
              ? {
                  ...user,
                  allowedProfileIds: Array.from(new Set([...user.allowedProfileIds, body.profileId!])),
                }
              : user,
          ),
        };
      });

      const linkedUser = getUserByEmail(store, normalizedEmail);
      return Response.json({ ok: true, user: linkedUser });
    }

    if (body.action === "login") {
      if (!body.email?.trim() || !body.password?.trim() || !body.role) {
        return Response.json({ error: "Missing sign-in fields." }, { status: 400 });
      }

      const normalizedEmail = body.email.trim().toLowerCase();
      const store = await updateStore((currentStore) => {
        const existingUser = getUserByEmail(currentStore, normalizedEmail);
        if (!existingUser || existingUser.role !== body.role) {
          throw new Error("INVALID_LOGIN");
        }

        if (!verifySecret(body.password!.trim(), existingUser.passwordHash)) {
          throw new Error("INVALID_LOGIN");
        }

        const nextSession = createSession(existingUser.id);
        return {
          ...currentStore,
          users: currentStore.users.map((user) =>
            user.id === existingUser.id
              ? {
                  ...user,
                  lastLoginAt: new Date().toISOString(),
                }
              : user,
          ),
          sessions: [
            ...currentStore.sessions.filter((session) => session.userId !== existingUser.id),
            nextSession,
          ],
        };
      });

      const signedInUser = getUserByEmail(store, normalizedEmail);
      const session = store.sessions.find((item) => item.userId === signedInUser?.id);

      if (session) {
        cookieStore.set(appConfig.cookieName, session.id, sessionCookieOptions(session.expiresAt));
      }

      return Response.json(sessionPayload(signedInUser ?? null));
    }

    return Response.json({ error: "Unsupported auth action." }, { status: 400 });
  } catch (error) {
    const message =
      error instanceof Error && error.message === "EMAIL_EXISTS"
        ? "That caregiver email is already registered."
        : error instanceof Error && error.message === "USER_NOT_FOUND"
          ? "That caregiver account was not found for this role."
          : error instanceof Error && error.message === "INVALID_LOGIN"
            ? "The email, role, or password did not match."
            : error instanceof Error
              ? error.message
              : "Authentication failed.";

    return Response.json({ error: message }, { status: 500 });
  }
}
