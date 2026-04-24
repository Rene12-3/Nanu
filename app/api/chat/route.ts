import { cookies } from "next/headers";
import OpenAI from "openai";
import { appConfig, assertServerEnv } from "@/lib/app-config";
import { buildSystemPrompt, type LanguageMode, type Role } from "@/lib/system-prompt";
import type { LessonTrackId } from "@/lib/lesson-flows";
import {
  getSelectedProfile,
  getUserBySessionId,
  readStore,
  updateSelectedProfile,
  updateStore,
  userCanAccessProfile,
} from "@/lib/progress-store";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type ChatRequestBody = {
  role: Role;
  languageMode: LanguageMode;
  messages: ChatMessage[];
  lessonContext?: {
    lessonId: LessonTrackId;
    lessonLabel: string;
    lessonSummary: string;
    childGoal: string;
    parentSupport: string;
    lecturerFocus: string;
    currentStepTitle: string;
    currentStepPrompt: string;
    progressSigns: string[];
  };
  childTheme?: "girl" | "boy" | "neutral";
  profileId?: string;
};

const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";

const client = apiKey ? new OpenAI({ apiKey }) : null;

export async function POST(request: Request) {
  if (!client) {
    return Response.json(
      {
        error: "Missing OPENAI_API_KEY. Add it to your .env.local file before chatting.",
      },
      { status: 500 },
    );
  }

  try {
    assertServerEnv();
    const body = (await request.json()) as ChatRequestBody;

    if (!body.messages?.length) {
      return Response.json({ error: "At least one message is required." }, { status: 400 });
    }

    const cookieStore = await cookies();
    const sessionId = cookieStore.get(appConfig.cookieName)?.value;
    const savedStore = await readStore();
    const authUser = getUserBySessionId(savedStore, sessionId);
    const profile =
      savedStore.profiles.find((item) => item.id === body.profileId) ?? getSelectedProfile(savedStore);

    if (!userCanAccessProfile(authUser, profile.id, body.role)) {
      return Response.json(
        { error: "You are not authorized to chat as this caregiver for the selected learner." },
        { status: 403 },
      );
    }

    const completedStepsSummary = Object.values(profile.lessonProgress)
      .map((progress) => `${progress.lessonId}: ${progress.completedStepIndexes.length} completed`)
      .join("; ");
    const recentActivitySummary =
      profile.progressEvents
        .slice(-3)
        .map((event) => `${event.lessonId} - ${event.stepTitle}: ${event.note}`)
        .join(" | ") || "No recent activity yet.";

    const systemPrompt = buildSystemPrompt(body.role, body.languageMode, body.lessonContext, {
      completedStepsSummary,
      recentActivitySummary,
    });

    const input = body.messages.map((message) => ({
      role: message.role,
      content: message.content,
    }));

    const response = await client.responses.create({
      model,
      instructions: systemPrompt,
      input,
      temperature: 0.7,
      max_output_tokens: 220,
    });

    const reply = response.output_text?.trim();

    if (!reply) {
      return Response.json(
        { error: "The model returned an empty response. Please try again." },
        { status: 502 },
      );
    }

    await updateStore((store) => {
      const activeProfile =
        store.profiles.find((item) => item.id === body.profileId) ?? getSelectedProfile(store);
      const now = new Date().toISOString();
      const lessonId = body.lessonContext?.lessonId ?? activeProfile.activeLessonId;
      const existingProgress = activeProfile.lessonProgress[lessonId];
      const recentMessages = [
        ...activeProfile.conversationHistory,
        {
          role: body.messages[body.messages.length - 1].role,
          content: body.messages[body.messages.length - 1].content,
          createdAt: now,
        },
        {
          role: "assistant" as const,
          content: reply,
          createdAt: now,
        },
      ].slice(-30);

      const nextEvents = [
        ...activeProfile.progressEvents,
        {
          type: "chat" as const,
          role: body.role,
          lessonId,
          stepTitle: body.lessonContext?.currentStepTitle ?? "Open chat",
          note: body.messages[body.messages.length - 1].content.slice(0, 120),
          createdAt: now,
        },
      ].slice(-40);

      return updateSelectedProfile(
        {
          ...store,
          selectedProfileId: activeProfile.id,
        },
        (currentProfile) => ({
          ...currentProfile,
          childTheme: body.childTheme ?? currentProfile.childTheme,
          lastRole: body.role,
          activeLessonId: lessonId,
          lastUpdatedAt: now,
          conversationHistory: recentMessages,
          progressEvents: nextEvents,
          lessonProgress: {
            ...currentProfile.lessonProgress,
            [lessonId]: {
              ...existingProgress,
              lastStepIndex: body.lessonContext
                ? Math.max(existingProgress.lastStepIndex, 0)
                : existingProgress.lastStepIndex,
              updatedAt: now,
            },
          },
        }),
      );
    });

    return Response.json({ reply });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown server error.";
    return Response.json({ error: message }, { status: 500 });
  }
}
