"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { getLessonTrack, lessonTracks, type LessonTrackId } from "@/lib/lesson-flows";

type Role = "child" | "parent" | "lecturer";
type CaregiverRole = "parent" | "lecturer";
type LanguageMode = "auto" | "english" | "swahili" | "both";
type ChildTheme = "girl" | "boy" | "neutral";
type ViewTab = "access" | "student" | "parent" | "lecturer" | "bot";

function getRoleLabel(role: Role) {
  if (role === "child") {
    return "Student";
  }

  if (role === "parent") {
    return "Parent";
  }

  return "Lecturer";
}

type Message = {
  role: "user" | "assistant";
  content: string;
};

type ProfileSummary = {
  id: string;
  name: string;
  childTheme: ChildTheme;
  lastUpdatedAt: string;
};

type AuthSession = {
  isSignedIn: boolean;
  user: null | {
    id: string;
    name: string;
    email: string;
    role: CaregiverRole;
    allowedProfileIds: string[];
  };
};

type ProgressSummary = {
  selectedProfileId: string;
  profiles: ProfileSummary[];
  profileName: string;
  childTheme: ChildTheme;
  lastRole: Role;
  activeLessonId: LessonTrackId;
  lastUpdatedAt: string;
  lessonSummaries: Array<{
    lessonId: LessonTrackId;
    lessonLabel: string;
    completedCount: number;
    totalSteps: number;
    completedStepIndexes: number[];
    lastStepIndex: number;
    updatedAt: string;
    progressLabel: string;
  }>;
  recentEvents: Array<{
    type: "chat" | "step-completed" | "lesson-selected";
    role: Role;
    lessonId: LessonTrackId;
    stepTitle: string;
    note: string;
    createdAt: string;
  }>;
  recentMessages: Array<{
    role: "user" | "assistant";
    content: string;
    createdAt: string;
  }>;
  totals: {
    completedSteps: number;
    totalLessons: number;
    totalMessages: number;
  };
  auth: AuthSession;
};

const starterPrompts: Record<Role, string[]> = {
  child: [
    "Help me practice greetings.",
    "Teach me counting with simple steps.",
    "Nisaidie kujifunza kuuza bidhaa.",
  ],
  parent: [
    "Summarize my child's progress in simple language.",
    "Give me a home activity for communication practice.",
    "How can I support work readiness at home?",
  ],
  lecturer: [
    "Create a simple lesson on communication skills.",
    "Suggest an intervention for a visual learner.",
    "Help me track progress for three students.",
  ],
};

function fallbackReply(role: Role, message: string, lessonLabel: string, stepTitle: string) {
  const trimmed = message.trim();

  if (role === "child") {
    return [
      "Great job trying. Let us do one small step together.",
      `Lesson: ${lessonLabel}. Step: ${stepTitle}.`,
      `You said: "${trimmed}".`,
      "Try this: say one short sentence.",
      "Hebu jaribu tena kwa sentensi moja fupi.",
      "Choose A or B: A. Hello. B. Please help me.",
      "",
      "Demo mode: add your OpenAI API key for full chatbot feedback.",
    ].join("\n");
  }

  if (role === "parent") {
    return [
      `Quick feedback for ${lessonLabel}: the learner is practicing ${stepTitle.toLowerCase()}.`,
      "Home idea: repeat the same task once today with praise and one clear step.",
      `Your note: "${trimmed}".`,
      "",
      "Demo mode: add your OpenAI API key for fuller parent coaching.",
    ].join("\n");
  }

  return [
    `Quick teaching feedback for ${lessonLabel}: focus on ${stepTitle.toLowerCase()}.`,
    "Suggested support: use one model example, one visual cue, and one repetition round.",
    `Your note: "${trimmed}".`,
    "",
    "Demo mode: add your OpenAI API key for fuller lecturer guidance.",
  ].join("\n");
}

export default function HomePage() {
  const [role, setRole] = useState<Role>("child");
  const [languageMode, setLanguageMode] = useState<LanguageMode>("auto");
  const [childTheme, setChildTheme] = useState<ChildTheme>("neutral");
  const [activeTab, setActiveTab] = useState<ViewTab>("access");
  const [selectedProfileId, setSelectedProfileId] = useState<string>("");
  const [newProfileName, setNewProfileName] = useState("");
  const [selectedLessonId, setSelectedLessonId] = useState<LessonTrackId>("communication");
  const [selectedStepIndex, setSelectedStepIndex] = useState(0);
  const [completedStepIndexes, setCompletedStepIndexes] = useState<number[]>([]);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content:
        "Hello! I am your learning companion.\nHabari! Mimi ni msaidizi wako wa kujifunza.",
    },
  ]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingProgress, setIsLoadingProgress] = useState(true);
  const [progressSummary, setProgressSummary] = useState<ProgressSummary | null>(null);
  const [authSession, setAuthSession] = useState<AuthSession>({
    isSignedIn: false,
    user: null,
  });

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginRole, setLoginRole] = useState<CaregiverRole>("parent");
  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerRole, setRegisterRole] = useState<CaregiverRole>("parent");
  const [grantEmail, setGrantEmail] = useState("");
  const [grantRole, setGrantRole] = useState<CaregiverRole>("parent");

  const selectedLesson = useMemo(() => getLessonTrack(selectedLessonId), [selectedLessonId]);
  const selectedStep = selectedLesson.steps[selectedStepIndex];
  const suggestions = useMemo(() => starterPrompts[role], [role]);

  const roleStarter = selectedLesson.starterPrompts[role];
  const roleFollowUpPrompt = useMemo(() => {
    if (role === "child") {
      return selectedStep.childPrompt;
    }

    if (role === "parent") {
      return `My child is on "${selectedStep.title}" in the ${selectedLesson.label} lesson. Give me a short progress note and one home practice idea.`;
    }

    return `My student is on "${selectedStep.title}" in the ${selectedLesson.label} lesson. Give me a short teaching strategy and one intervention idea.`;
  }, [role, selectedLesson, selectedStep]);

  const visibleProfiles = useMemo(() => {
    if (!progressSummary) {
      return [];
    }

    if (role === "child") {
      return progressSummary.profiles;
    }

    if (!authSession.user || authSession.user.role !== role) {
      return [];
    }

    return progressSummary.profiles.filter((profile) =>
      authSession.user?.allowedProfileIds.includes(profile.id),
    );
  }, [authSession.user, progressSummary, role]);

  const shellClassName = useMemo(() => {
    if (role !== "child") {
      return "shell";
    }

    return `shell shell-child-${childTheme}`;
  }, [childTheme, role]);

  useEffect(() => {
    void refreshAll(true);
  }, []);

  useEffect(() => {
    const lessonSummary = progressSummary?.lessonSummaries.find(
      (lesson) => lesson.lessonId === selectedLessonId,
    );

    if (lessonSummary) {
      setCompletedStepIndexes(lessonSummary.completedStepIndexes);
      setSelectedStepIndex(
        Math.min(lessonSummary.lastStepIndex, getLessonTrack(selectedLessonId).steps.length - 1),
      );
    }
  }, [progressSummary, selectedLessonId]);

  useEffect(() => {
    if (!visibleProfiles.length) {
      return;
    }

    const hasSelected = visibleProfiles.some((profile) => profile.id === selectedProfileId);
    if (!hasSelected) {
      const nextProfile = visibleProfiles[0];
      setSelectedProfileId(nextProfile.id);
      void updateProgress({
        action: "select-profile",
        profileId: nextProfile.id,
      }).catch(() => {
        setError("Could not switch to an accessible learner.");
      });
    }
  }, [selectedProfileId, visibleProfiles]);

  useEffect(() => {
    const nextTabMap: Record<Role, ViewTab> = {
      child: "student",
      parent: "parent",
      lecturer: "lecturer",
    };
    setActiveTab(nextTabMap[role]);
  }, [role]);

  async function refreshAll(initialLoad = false) {
    try {
      const [progressResponse, authResponse] = await Promise.all([
        fetch("/api/progress"),
        fetch("/api/auth"),
      ]);

      const progressData = (await progressResponse.json()) as ProgressSummary;
      const authData = (await authResponse.json()) as AuthSession;

      if (!progressResponse.ok) {
        throw new Error("Could not load progress.");
      }

      setProgressSummary(progressData);
      setAuthSession(authData);
      setSelectedProfileId(progressData.selectedProfileId);
      setChildTheme(progressData.childTheme);
      setSelectedLessonId(progressData.activeLessonId);

      const activeLessonSummary = progressData.lessonSummaries.find(
        (lesson) => lesson.lessonId === progressData.activeLessonId,
      );

      if (activeLessonSummary) {
        setCompletedStepIndexes(activeLessonSummary.completedStepIndexes);
        setSelectedStepIndex(
          Math.min(
            activeLessonSummary.lastStepIndex,
            getLessonTrack(progressData.activeLessonId).steps.length - 1,
          ),
        );
      }
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not load the chatbot.";
      setError(message);
    } finally {
      if (initialLoad) {
        setIsLoadingProgress(false);
      }
    }
  }

  async function updateProgress(action: {
    action: "complete-step" | "select-lesson" | "set-child-theme" | "create-profile" | "select-profile";
    lessonId?: LessonTrackId;
    stepIndex?: number;
    childTheme?: ChildTheme;
    profileId?: string;
    profileName?: string;
  }) {
    const response = await fetch("/api/progress", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...action,
        role,
      }),
    });

    const data = (await response.json()) as ProgressSummary | { error?: string };
    if (!response.ok || !("lessonSummaries" in data)) {
      throw new Error(("error" in data && data.error) || "Could not update progress.");
    }

    setProgressSummary(data);
    setAuthSession(data.auth);
    setSelectedProfileId(data.selectedProfileId);
    setChildTheme(data.childTheme);
    setSelectedLessonId(data.activeLessonId);
    return data;
  }

  async function updateAuth(action: {
    action: "register" | "login" | "logout" | "grant-profile";
    name?: string;
    email?: string;
    password?: string;
    role?: CaregiverRole;
    profileId?: string;
  }) {
    const response = await fetch("/api/auth", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(action),
    });

    const data = (await response.json()) as AuthSession | { error?: string; ok?: boolean };
    if (!response.ok) {
      throw new Error(("error" in data && data.error) || "Authentication failed.");
    }

    if ("isSignedIn" in data) {
      setAuthSession(data);
    }

    await refreshAll();
    return data;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedInput = input.trim();
    if (!trimmedInput || isLoading || !selectedProfileId) {
      return;
    }

    const nextMessages = [...messages, { role: "user" as const, content: trimmedInput }];
    setMessages(nextMessages);
    setInput("");
    setError(null);
    setIsLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, 12000);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          role,
          languageMode,
          messages: nextMessages,
          childTheme,
          profileId: selectedProfileId,
          lessonContext: {
            lessonId: selectedLesson.id,
            lessonLabel: selectedLesson.label,
            lessonSummary: selectedLesson.summary,
            childGoal: selectedLesson.childGoal,
            parentSupport: selectedLesson.parentSupport,
            lecturerFocus: selectedLesson.lecturerFocus,
            currentStepTitle: selectedStep.title,
            currentStepPrompt: selectedStep.childPrompt,
            progressSigns: selectedLesson.progressSigns,
          },
        }),
      });

      const data = (await response.json()) as { reply?: string; error?: string };
      const reply = data.reply;

      if (!response.ok || !reply) {
        throw new Error(data.error || "The chatbot could not respond right now.");
      }

      setMessages((currentMessages) => [
        ...currentMessages,
        {
          role: "assistant",
          content: reply,
        },
      ]);

      await refreshAll();
    } catch (caughtError) {
      const message =
        caughtError instanceof DOMException && caughtError.name === "AbortError"
          ? "The live chatbot took too long to respond."
          : caughtError instanceof Error
            ? caughtError.message
            : "Something went wrong.";

      const demoReply = fallbackReply(role, trimmedInput, selectedLesson.label, selectedStep.title);
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          role: "assistant",
          content: demoReply,
        },
      ]);
      setError(`${message} Using demo feedback mode for now.`);
    } finally {
      window.clearTimeout(timeoutId);
      setIsLoading(false);
    }
  }

  function quickFill(prompt: string) {
    setInput(prompt);
  }

  function changeRole(nextRole: Role) {
    setRole(nextRole);
    setError(null);
  }

  function selectLesson(lessonId: LessonTrackId) {
    setSelectedLessonId(lessonId);
    const nextLesson = getLessonTrack(lessonId);
    setInput(nextLesson.starterPrompts[role]);
    void updateProgress({
      action: "select-lesson",
      lessonId,
    }).catch((caughtError) => {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not save the selected lesson.";
      setError(message);
    });
  }

  function openStep(stepIndex: number) {
    setSelectedStepIndex(stepIndex);
    const step = selectedLesson.steps[stepIndex];

    if (role === "child") {
      setInput(step.childPrompt);
      return;
    }

    if (role === "parent") {
      setInput(
        `My child is working on "${step.title}" in the ${selectedLesson.label} lesson. Give me one short progress note and one home support activity.`,
      );
      return;
    }

    setInput(
      `My student is working on "${step.title}" in the ${selectedLesson.label} lesson. Give me one short teaching strategy and one intervention idea.`,
    );
  }

  function markStepDone() {
    const nextCompleted = completedStepIndexes.includes(selectedStepIndex)
      ? completedStepIndexes
      : [...completedStepIndexes, selectedStepIndex].sort((a, b) => a - b);

    setCompletedStepIndexes(nextCompleted);
    void updateProgress({
      action: "complete-step",
      lessonId: selectedLesson.id,
      stepIndex: selectedStepIndex,
    }).catch((caughtError) => {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not save the completed step.";
      setError(message);
    });
  }

  function goToNextStep() {
    if (selectedStepIndex >= selectedLesson.steps.length - 1) {
      return;
    }

    const nextStepIndex = selectedStepIndex + 1;
    setSelectedStepIndex(nextStepIndex);
    openStep(nextStepIndex);
  }

  function changeChildTheme(nextTheme: ChildTheme) {
    setChildTheme(nextTheme);
    void updateProgress({
      action: "set-child-theme",
      childTheme: nextTheme,
    }).catch((caughtError) => {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not save the child theme.";
      setError(message);
    });
  }

  function switchProfile(profileId: string) {
    setMessages([
      {
        role: "assistant",
        content:
          "Hello! I am your learning companion.\nHabari! Mimi ni msaidizi wako wa kujifunza.",
      },
    ]);
    setInput("");
    void updateProgress({
      action: "select-profile",
      profileId,
    }).catch((caughtError) => {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not switch learner profile.";
      setError(message);
    });
  }

  async function createLearnerProfile() {
    if (!newProfileName.trim()) {
      setError("Please enter a learner name first.");
      return;
    }

    try {
      const data = await updateProgress({
        action: "create-profile",
        profileName: newProfileName.trim(),
      });

      setMessages([
        {
          role: "assistant",
          content: `Hello ${data.profileName}! I am your learning companion.\nHabari ${data.profileName}! Mimi ni msaidizi wako wa kujifunza.`,
        },
      ]);
      setNewProfileName("");
      setInput("");
      setError(null);
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not create the learner profile.";
      setError(message);
    }
  }

  async function signInCaregiver() {
    try {
      await updateAuth({
        action: "login",
        email: loginEmail,
        password: loginPassword,
        role: loginRole,
      });
      setLoginPassword("");
      setError(null);
      setRole(loginRole);
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not sign in caregiver.";
      setError(message);
    }
  }

  async function registerCaregiver() {
    if (!selectedProfileId) {
      setError("Choose a learner profile before creating a caregiver account.");
      return;
    }

    try {
      await updateAuth({
        action: "register",
        name: registerName,
        email: registerEmail,
        password: registerPassword,
        role: registerRole,
        profileId: selectedProfileId,
      });
      setRegisterName("");
      setRegisterEmail("");
      setRegisterPassword("");
      setError(null);
      setRole(registerRole);
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not create caregiver account.";
      setError(message);
    }
  }

  async function grantCaregiverAccess() {
    if (!selectedProfileId) {
      setError("Choose a learner profile before linking a caregiver.");
      return;
    }

    try {
      await updateAuth({
        action: "grant-profile",
        email: grantEmail,
        role: grantRole,
        profileId: selectedProfileId,
      });
      setGrantEmail("");
      setError(null);
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not link caregiver access.";
      setError(message);
    }
  }

  async function signOutCaregiver() {
    try {
      await updateAuth({
        action: "logout",
      });
      setRole("child");
      setActiveTab("access");
      setError(null);
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Could not sign out caregiver.";
      setError(message);
    }
  }

  function renderAccessPage() {
    return (
      <section className="page-card">
        <div className="page-header">
          <p className="eyebrow">Access</p>
          <h2>Parent and lecturer access</h2>
          <p className="lede compact">
            Create parent or lecturer accounts, sign in, and link learner profiles from one place.
          </p>
        </div>

        <div className="two-column-grid">
          <div className="panel-card">
            <h3>Sign in parent or lecturer</h3>
            <div className="form-stack">
              <input value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} placeholder="Caregiver email" />
              <select value={loginRole} onChange={(event) => setLoginRole(event.target.value as CaregiverRole)}>
                <option value="parent">Parent</option>
                <option value="lecturer">Lecturer</option>
              </select>
              <input
                value={loginPassword}
                onChange={(event) => setLoginPassword(event.target.value)}
                placeholder="Password"
                type="password"
              />
              <button type="button" onClick={signInCaregiver}>Sign in</button>
            </div>
          </div>

          <div className="panel-card">
            <h3>Create parent or lecturer account</h3>
            <div className="form-stack">
              <input value={registerName} onChange={(event) => setRegisterName(event.target.value)} placeholder="Parent or lecturer name" />
              <input value={registerEmail} onChange={(event) => setRegisterEmail(event.target.value)} placeholder="Parent or lecturer email" />
              <select value={registerRole} onChange={(event) => setRegisterRole(event.target.value as CaregiverRole)}>
                <option value="parent">Parent</option>
                <option value="lecturer">Lecturer</option>
              </select>
              <input
                value={registerPassword}
                onChange={(event) => setRegisterPassword(event.target.value)}
                placeholder="Password"
                type="password"
              />
              <button type="button" onClick={registerCaregiver}>Create caregiver</button>
            </div>
          </div>
        </div>

        <div className="two-column-grid">
          <div className="panel-card">
            <h3>Create learner</h3>
            <div className="form-row">
              <input value={newProfileName} onChange={(event) => setNewProfileName(event.target.value)} placeholder="Learner name" />
              <button type="button" onClick={createLearnerProfile}>Add learner</button>
            </div>
            <div className="profile-list short-list">
              {progressSummary?.profiles.map((profile) => (
                <button
                  className={`profile-card ${profile.id === selectedProfileId ? "profile-card-active" : ""}`}
                  key={profile.id}
                  type="button"
                  onClick={() => switchProfile(profile.id)}
                >
                  <span>{profile.name}</span>
                  <span>{profile.childTheme}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="panel-card">
            <h3>Link parent or lecturer to learner</h3>
            <p className="overview-copy">
              Give an existing parent or lecturer access to the currently selected learner.
            </p>
            <div className="form-stack">
              <input value={grantEmail} onChange={(event) => setGrantEmail(event.target.value)} placeholder="Existing parent or lecturer email" />
              <select value={grantRole} onChange={(event) => setGrantRole(event.target.value as CaregiverRole)}>
                <option value="parent">Parent</option>
                <option value="lecturer">Lecturer</option>
              </select>
              <button type="button" onClick={grantCaregiverAccess}>Link access</button>
              {authSession.user ? <button type="button" onClick={signOutCaregiver}>Sign out {authSession.user.name}</button> : null}
            </div>
          </div>
        </div>
      </section>
    );
  }

  function renderRolePage(currentRole: Role) {
    const roleLabel = getRoleLabel(currentRole);
    const roleDescription =
      currentRole === "child"
        ? "Choose learner look, lesson track, and step-based practice."
        : currentRole === "parent"
          ? "View learner progress and get short home support ideas."
          : "Review learner progress and get short classroom support ideas.";

    const roleLocked = currentRole !== "child" && (!authSession.user || authSession.user.role !== currentRole);

    return (
      <section className="page-card">
        <div className="page-header">
          <p className="eyebrow">{roleLabel}</p>
          <h2>{roleLabel} view</h2>
          <p className="lede compact">{roleDescription}</p>
        </div>

        {roleLocked ? (
          <div className="panel-card">
            <h3>{roleLabel} access required</h3>
            <p className="overview-copy">
              Sign in as a {roleLabel.toLowerCase()} and link the learner profile from the Access page first.
            </p>
            <div className="form-stack">
              <button
                type="button"
                onClick={() => {
                  setLoginRole(currentRole === "parent" ? "parent" : "lecturer");
                  setActiveTab("access");
                }}
              >
                Go to {roleLabel} sign in
              </button>
            </div>
          </div>
        ) : (
          <div className="three-panel-grid">
            <div className="panel-card">
              <h3>Current learner</h3>
              <p className="overview-title">{progressSummary?.profileName ?? "No learner selected"}</p>
              <p className="overview-copy">Role: {roleLabel}</p>
              {currentRole === "child" ? (
                <div className="form-stack">
                  <div className="theme-chooser">
                    <button
                      className={`theme-card theme-card-girl ${childTheme === "girl" ? "theme-card-active" : ""}`}
                      type="button"
                      onClick={() => changeChildTheme("girl")}
                    >
                      <span className="theme-card-label">Girl</span>
                      <span className="theme-card-copy">Pink bows and hearts</span>
                    </button>
                    <button
                      className={`theme-card theme-card-boy ${childTheme === "boy" ? "theme-card-active" : ""}`}
                      type="button"
                      onClick={() => changeChildTheme("boy")}
                    >
                      <span className="theme-card-label">Boy</span>
                      <span className="theme-card-copy">Blue with white polka dots</span>
                    </button>
                    <button
                      className={`theme-card ${childTheme === "neutral" ? "theme-card-active" : ""}`}
                      type="button"
                      onClick={() => changeChildTheme("neutral")}
                    >
                      <span className="theme-card-label">Neutral</span>
                      <span className="theme-card-copy">Soft classroom colors</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="panel-card">
              <h3>Lesson tracks</h3>
              <div className="lesson-grid compact-grid">
                {lessonTracks.map((lesson) => (
                  <button
                    className={`lesson-card ${lesson.id === selectedLesson.id ? "lesson-card-active" : ""}`}
                    key={lesson.id}
                    type="button"
                    onClick={() => selectLesson(lesson.id)}
                  >
                    <p className="lesson-emoji">{lesson.emoji}</p>
                    <p className="lesson-title">{lesson.label}</p>
                    <p className="lesson-summary">{lesson.summary}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="panel-card">
              <h3>Progress</h3>
              {isLoadingProgress ? <p className="overview-copy">Loading progress...</p> : null}
              {!isLoadingProgress && progressSummary ? (
                <div className="progress-mini-list">
                  {progressSummary.lessonSummaries.map((lesson) => (
                    <div className="progress-mini-row" key={lesson.lessonId}>
                      <span>{lesson.lessonLabel}</span>
                      <span>{lesson.progressLabel}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {currentRole === "lecturer" ? (
              <div className="panel-card wide-panel lecturer-scene-card">
                <div className="lecturer-scene">
                  <div className="scene-board" />
                  <div className="scene-paper" />
                  <div className="scene-grass" />
                  <div className="scene-leaves" />
                  <div className="uniform-child uniform-child-left">
                    <div className="child-head" />
                    <div className="child-hair child-hair-pigtails" />
                    <div className="child-body child-body-skirt" />
                    <div className="child-bag" />
                    <div className="child-legs" />
                  </div>
                  <div className="uniform-child uniform-child-right">
                    <div className="child-head" />
                    <div className="child-hair child-hair-short" />
                    <div className="child-body child-body-shorts" />
                    <div className="child-legs" />
                  </div>
                </div>
              </div>
            ) : null}

            <div className="panel-card wide-panel">
              <h3>Steps for {selectedLesson.label}</h3>
              <div className="step-list compact-grid">
                {selectedLesson.steps.map((step, index) => (
                  <button
                    className={`step-card ${index === selectedStepIndex ? "step-card-active" : ""}`}
                    key={step.title}
                    type="button"
                    onClick={() => openStep(index)}
                  >
                    <span>
                      {index + 1}. {step.title}
                    </span>
                    <span>{completedStepIndexes.includes(index) ? "Done" : "Open"}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  function renderBotPage() {
    return (
      <section className="page-card bot-page">
        <div className="page-header">
          <p className="eyebrow">Bot</p>
          <h2>Interactive chatbot</h2>
          <p className="lede compact">
            Chat here after choosing the learner and the role page you want to work from.
          </p>
        </div>

        <div className="chat-shell">
          <div className="chat-toolbar">
            <div>
              <p className="message-label">Current mode</p>
              <p className="overview-title">
                {getRoleLabel(role)} for{" "}
                {progressSummary?.profileName ?? "learner"}
              </p>
            </div>
            <div className="toolbar-actions">
              <button type="button" onClick={() => quickFill(roleStarter)}>Start lesson</button>
              <button type="button" onClick={() => quickFill(roleFollowUpPrompt)}>
                {role === "child" ? "Practice step" : "Get support"}
              </button>
            </div>
          </div>

          <div className="messages">
            {messages.map((message, index) => (
              <article className={`message message-${message.role}`} key={`${message.role}-${index}`}>
                <p className="message-label">{message.role === "assistant" ? "Guide" : "You"}</p>
                <p className="message-content">{message.content}</p>
              </article>
            ))}

            {isLoading ? (
              <article className="message message-assistant">
                <p className="message-label">Guide</p>
                <p className="message-content">Thinking...\nNafikiri...</p>
              </article>
            ) : null}
          </div>

          <form className="composer" onSubmit={handleSubmit}>
            <label className="sr-only" htmlFor="message">
              Type your message
            </label>
            <textarea
              id="message"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type a message or ask for help..."
              rows={4}
            />

            <div className="composer-actions">
              <div className="helper-actions" aria-label="Helpful actions">
                <button type="button" onClick={() => quickFill("Please repeat that simply.")}>
                  Simplify this
                </button>
                <button type="button" onClick={() => quickFill("Please repeat that again.")}>
                  Repeat
                </button>
                <button type="button" onClick={markStepDone}>
                  Mark step done
                </button>
                <button type="button" onClick={goToNextStep}>
                  Next step
                </button>
              </div>

              <button className="send-button" disabled={isLoading || !input.trim()} type="submit">
                Send
              </button>
            </div>

            {error ? <p className="error-text">{error}</p> : null}
          </form>

          <div className="quick-feedback">
            <div className="panel-card">
              <h3>Quick prompts</h3>
              <div className="suggestions compact-grid">
                {suggestions.map((suggestion) => (
                  <button
                    className="suggestion-card"
                    key={suggestion}
                    type="button"
                    onClick={() => quickFill(suggestion)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>

            <div className="panel-card">
              <h3>Recent activity</h3>
              {progressSummary?.recentEvents.length ? (
                <div className="activity-list">
                  {progressSummary.recentEvents.map((event) => (
                    <article className="activity-card" key={`${event.createdAt}-${event.note}`}>
                      <p className="activity-title">{event.stepTitle}</p>
                      <p className="activity-copy">{event.note}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="overview-copy">Activity will appear here after lessons and chats.</p>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <main className={shellClassName}>
      <section className="hero hero-single">
        <div className="hero-copy">
          <p className="eyebrow">Learning Bridge</p>
          <h1>Accessible chatbot with simpler pages and faster guidance.</h1>
          <p className="lede">
            Access, Student, Parent, Teacher, and Bot now each have their own page so the app stays
            shorter and easier to use.
          </p>
        </div>
      </section>

      <nav className="top-tabs" aria-label="Main pages">
        <button className={activeTab === "access" ? "tab-active" : ""} onClick={() => setActiveTab("access")} type="button">
          Access
        </button>
        <button className={activeTab === "student" ? "tab-active" : ""} onClick={() => { changeRole("child"); setActiveTab("student"); }} type="button">
          Student
        </button>
        <button className={activeTab === "parent" ? "tab-active" : ""} onClick={() => { changeRole("parent"); setActiveTab("parent"); }} type="button">
          Parent
        </button>
        <button className={activeTab === "lecturer" ? "tab-active" : ""} onClick={() => { changeRole("lecturer"); setActiveTab("lecturer"); }} type="button">
          Lecturer
        </button>
        <button className={activeTab === "bot" ? "tab-active" : ""} onClick={() => setActiveTab("bot")} type="button">
          Bot
        </button>
      </nav>

      {activeTab === "access" ? renderAccessPage() : null}
      {activeTab === "student" ? renderRolePage("child") : null}
      {activeTab === "parent" ? renderRolePage("parent") : null}
      {activeTab === "lecturer" ? renderRolePage("lecturer") : null}
      {activeTab === "bot" ? renderBotPage() : null}
    </main>
  );
}
