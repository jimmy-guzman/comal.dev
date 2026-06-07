export const MODEL_GROUPS = [
  {
    label: "OpenAI",
    models: [
      { id: "openai/gpt-5.5", name: "GPT-5.5" },
      { id: "openai/gpt-5.4", name: "GPT-5.4" },
      { id: "openai/gpt-5.4-mini", name: "GPT-5.4 Mini" },
      { id: "openai/o4-mini", name: "o4 Mini" },
    ],
    provider: "openai",
  },
  {
    label: "Anthropic",
    models: [
      { id: "anthropic/claude-opus-4.7", name: "Claude Opus 4.7" },
      { id: "anthropic/claude-sonnet-4.6", name: "Claude Sonnet 4.6" },
      { id: "anthropic/claude-haiku-4.5", name: "Claude Haiku 4.5" },
    ],
    provider: "anthropic",
  },
  {
    label: "Google",
    models: [
      { id: "google/gemini-3.1-pro-preview", name: "Gemini 3.1 Pro" },
      { id: "google/gemini-2.5-pro", name: "Gemini 2.5 Pro" },
      { id: "google/gemini-2.5-flash", name: "Gemini 2.5 Flash" },
    ],
    provider: "google",
  },
  {
    label: "Qwen",
    models: [
      { id: "qwen/qwen3.6-flash", name: "Qwen3.6 Flash" },
      { id: "qwen/qwen3.5-plus-20260420", name: "Qwen3.5 Plus" },
      { id: "qwen/qwen3.7-max", name: "Qwen3.7 Max" },
    ],
    provider: "qwen",
  },
  {
    label: "MoonshotAI",
    models: [{ id: "moonshotai/kimi-k2.6", name: "Kimi K2.6" }],
    provider: "moonshotai",
  },
  {
    label: "DeepSeek",
    models: [
      { id: "deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro" },
      { id: "deepseek/deepseek-v4-flash", name: "DeepSeek V4 Flash" },
    ],
    provider: "deepseek",
  },
] as const satisfies {
  label: string;
  models: { id: string; name: string }[];
  provider: string;
}[];

type ModelGroup = (typeof MODEL_GROUPS)[number];

export type ModelId = ModelGroup["models"][number]["id"];

export const MODEL_IDS = MODEL_GROUPS.flatMap((group) => {
  return group.models.map((model) => {
    return model.id;
  });
});

export const getModelById = (id: string) => {
  for (const group of MODEL_GROUPS) {
    const match = group.models.find((model) => {
      return model.id === id;
    });

    if (match) {
      return { id: match.id, name: match.name, provider: group.provider };
    }
  }

  return undefined;
};
