export type LessonTrackId = "communication" | "sales" | "work-readiness";

export type LessonStep = {
  title: string;
  childPrompt: string;
};

export type LessonTrack = {
  id: LessonTrackId;
  label: string;
  emoji: string;
  summary: string;
  childGoal: string;
  parentSupport: string;
  lecturerFocus: string;
  progressSigns: string[];
  starterPrompts: {
    child: string;
    parent: string;
    lecturer: string;
  };
  steps: LessonStep[];
};

export const lessonTracks: LessonTrack[] = [
  {
    id: "communication",
    label: "Communication",
    emoji: "Speech",
    summary: "Practice greetings, asking for help, and short daily conversations.",
    childGoal: "Help the child greet people, ask for support, and answer simple questions.",
    parentSupport: "Reinforce greetings, turn-taking, and asking for help during daily routines.",
    lecturerFocus: "Support expressive language with visual prompts, repetition, and paired practice.",
    progressSigns: [
      "Uses simple greetings with less prompting",
      "Asks for help with short words or phrases",
      "Takes turns in a short conversation",
    ],
    starterPrompts: {
      child: "Let us start a communication lesson with simple greetings.",
      parent: "Give me a parent summary and one home activity for the communication lesson.",
      lecturer: "Give me a lecturer summary and one classroom strategy for the communication lesson.",
    },
    steps: [
      {
        title: "Greeting practice",
        childPrompt: "Teach me greeting practice with one short step at a time.",
      },
      {
        title: "Ask for help",
        childPrompt: "Help me practice saying: please help me.",
      },
      {
        title: "Short conversation",
        childPrompt: "Practice a short conversation with me using very simple words.",
      },
    ],
  },
  {
    id: "sales",
    label: "Sales",
    emoji: "Shop",
    summary: "Learn product names, polite selling, money basics, and customer talk.",
    childGoal: "Help the child name items, greet customers, and make simple selling choices.",
    parentSupport: "Use pretend shop games at home with simple pricing and turn-taking.",
    lecturerFocus: "Build role-play activities around product identification and social selling skills.",
    progressSigns: [
      "Names a product or points to it correctly",
      "Uses a polite phrase with a customer",
      "Makes a simple choice about price or item",
    ],
    starterPrompts: {
      child: "Let us start a sales lesson with a pretend shop activity.",
      parent: "Give me a parent summary and one home activity for the sales lesson.",
      lecturer: "Give me a lecturer summary and one classroom strategy for the sales lesson.",
    },
    steps: [
      {
        title: "Name the item",
        childPrompt: "Teach me to name and describe one item in a pretend shop.",
      },
      {
        title: "Talk to a customer",
        childPrompt: "Help me practice talking to a customer with simple words.",
      },
      {
        title: "Choose price or item",
        childPrompt: "Give me a simple A or B choice about what to sell or how much it costs.",
      },
    ],
  },
  {
    id: "work-readiness",
    label: "Work Readiness",
    emoji: "Skills",
    summary: "Practice routines, following instructions, confidence, and simple job habits.",
    childGoal: "Help the child follow routines, complete small tasks, and build confidence.",
    parentSupport: "Practice one household responsibility with praise and clear steps.",
    lecturerFocus: "Use visual schedules, modeled routines, and predictable transitions.",
    progressSigns: [
      "Starts a task after a short prompt",
      "Follows two or three simple steps",
      "Shows pride after finishing a routine",
    ],
    starterPrompts: {
      child: "Let us start a work readiness lesson with a simple routine.",
      parent: "Give me a parent summary and one home activity for the work readiness lesson.",
      lecturer: "Give me a lecturer summary and one classroom strategy for the work readiness lesson.",
    },
    steps: [
      {
        title: "Get ready",
        childPrompt: "Teach me a simple get-ready routine step by step.",
      },
      {
        title: "Finish a small task",
        childPrompt: "Help me practice finishing one small task with praise and simple steps.",
      },
      {
        title: "Talk about doing a job",
        childPrompt: "Help me say what job task I can do today using simple words.",
      },
    ],
  },
];

export function getLessonTrack(trackId: LessonTrackId) {
  return lessonTracks.find((track) => track.id === trackId) ?? lessonTracks[0];
}
