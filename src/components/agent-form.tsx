"use client";

import { useForm, useStore } from "@tanstack/react-form";
import { compact, flatMap } from "es-toolkit";
import { useAction } from "next-safe-action/hooks";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";

import type { Permission } from "@/agents/tools/meta";
import type { OwnedAgent } from "@/components/agent-subagent-picker";
import type { FormAssertion } from "@/components/tool-call-assertion-form";
import type { ModelId } from "@/config/models";
import type { Scorer, ToolCallAssertion } from "@/lib/eval-input-schema";
import type { EvalRunSummary } from "@/lib/evals";
import type { ModelOutputCosts } from "@/lib/model-pricing";

import { createAgentAction } from "@/actions/create-agent";
import { updateAgentAction } from "@/actions/update-agent";
import { permissions } from "@/agents/tools/meta";
import { AgentEvalPicker } from "@/components/agent-eval-picker";
import { AgentSubagentPicker } from "@/components/agent-subagent-picker";
import { AgentToolPicker } from "@/components/agent-tool-picker";
import {
  formAssertionSchema,
  toFormAssertion,
  toServerAssertion,
  validateAssertionForm,
} from "@/components/tool-call-assertion-form";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MODEL_GROUPS, MODEL_IDS } from "@/config/models";
import { initialToolSelections } from "@/lib/agent-tool-selection";
import { SCORER_OPTIONS, STRING_SCORERS } from "@/lib/eval-input-schema";
import { formatModelCost } from "@/lib/format-model-cost";

const formSchema = z.object({
  defaultModelId: z.enum(MODEL_IDS),
  description: z.string().trim().max(500),
  evals: z.array(
    z
      .object({
        assertion: formAssertionSchema,
        expected: z.string().trim().min(1).max(10_000).optional(),
        id: z.string().optional(),
        input: z.string().trim().min(1).max(10_000),
        name: z.string().trim().min(1).max(200),
        scorer: z.enum(SCORER_OPTIONS),
        trials: z.number().int().min(1).max(10),
      })
      .superRefine((value, ctx) => {
        if (STRING_SCORERS.includes(value.scorer) && !value.expected) {
          ctx.addIssue({
            code: "custom",
            message: "Expected output is required for this scorer.",
            path: ["expected"],
          });
        }

        if (value.scorer === "tool-call") {
          for (const message of validateAssertionForm(value.assertion)) {
            ctx.addIssue({ code: "custom", message, path: ["assertion"] });
          }
        }
      }),
  ),
  name: z.string().trim().min(1).max(100),
  subAgents: z
    .array(
      z.object({
        alias: z
          .string()
          .trim()
          .min(1)
          .max(32)
          .regex(/^[\w-]+$/, "alias may only contain letters, numbers, hyphens, and underscores."),
        childAgentId: z.string().min(1),
        descriptionOverride: z.string().trim().max(1024),
        permission: z.enum(permissions),
      }),
    )
    .superRefine((items, ctx) => {
      const seenAliases = new Map<string, number>();
      const seenChildIds = new Map<string, number>();

      for (const [i, item] of items.entries()) {
        const alias = item.alias.trim();
        const prev = seenAliases.get(alias);

        if (prev === undefined) {
          seenAliases.set(alias, i);
        } else {
          ctx.addIssue({ code: "custom", message: "alias must be unique.", path: [i, "alias"] });
          ctx.addIssue({ code: "custom", message: "alias must be unique.", path: [prev, "alias"] });
        }

        const prevChild = seenChildIds.get(item.childAgentId);

        if (prevChild === undefined) {
          seenChildIds.set(item.childAgentId, i);
        } else {
          ctx.addIssue({
            code: "custom",
            message: "each agent can only be added once.",
            path: [i, "childAgentId"],
          });
          ctx.addIssue({
            code: "custom",
            message: "each agent can only be added once.",
            path: [prevChild, "childAgentId"],
          });
        }
      }
    }),
  systemPrompt: z.string().trim().min(1).max(20_000),
  tools: z.array(
    z.object({
      config: z.record(z.string(), z.unknown()),
      enabled: z.boolean(),
      toolId: z.string(),
    }),
  ),
});

interface InitialAgent {
  defaultModelId: string;
  description: null | string;
  evals: {
    assertion?: ToolCallAssertion;
    expected?: string;
    id: string;
    input: string;
    name: string;
    scorer: Scorer;
    trials: number;
  }[];
  id: string;
  name: string;
  subAgents: {
    alias: string;
    childAgentId: string;
    descriptionOverride: null | string;
    permission: Permission;
  }[];
  systemPrompt: string;
  tools: { config: unknown; toolId: string }[];
}

interface Props {
  evalRuns?: EvalRunSummary[];
  initialAgent?: InitialAgent;
  modelOutputCosts: ModelOutputCosts;
  ownedAgents?: OwnedAgent[];
}

const DEFAULT_MODEL_ID: ModelId = "google/gemini-2.5-flash";

const isModelId = (value: string): value is ModelId => {
  return (MODEL_IDS as readonly string[]).includes(value);
};

const resolveModelId = (incoming: string | undefined): ModelId => {
  return incoming && isModelId(incoming) ? incoming : DEFAULT_MODEL_ID;
};

const isStringArray = (v: unknown): v is string[] => {
  return Array.isArray(v) && v.every((i) => typeof i === "string");
};

const isRecord = (v: unknown): v is Record<string, unknown> => {
  return typeof v === "object" && v !== null && !Array.isArray(v);
};

const extractSubAgentErrors = (validationErrors: unknown): { message: string }[] => {
  if (!isRecord(validationErrors)) return [];

  const { subAgents } = validationErrors;

  if (!isRecord(subAgents)) return [];

  const messages = flatMap(Object.values(subAgents), (v) => {
    if (isStringArray(v)) return v;

    if (isRecord(v)) {
      const { childAgentId } = v;

      return isRecord(childAgentId) && isStringArray(childAgentId._errors)
        ? childAgentId._errors
        : [];
    }

    return [];
  });

  return compact(messages).map((message) => ({ message }));
};

const DEFAULT_OWNED_AGENTS: OwnedAgent[] = [];

const TAB_FIELDS = {
  basics: ["name", "description", "defaultModelId"],
  evals: ["evals"],
  prompt: ["systemPrompt"],
  "sub-agents": ["subAgents"],
  tools: ["tools"],
} satisfies Record<string, string[]>;

type TabKey = keyof typeof TAB_FIELDS;

const ErrorDot = () => {
  return (
    <span
      aria-hidden="true"
      className="bg-destructive absolute -top-0.5 -right-0.5 size-1.5 rounded-full"
    />
  );
};

const DEFAULT_EVAL_RUNS: EvalRunSummary[] = [];

export const AgentForm = ({
  evalRuns = DEFAULT_EVAL_RUNS,
  initialAgent,
  modelOutputCosts,
  ownedAgents = DEFAULT_OWNED_AGENTS,
}: Props) => {
  const router = useRouter();
  const isEdit = Boolean(initialAgent);
  const [subAgentErrors, setSubAgentErrors] = useState<{ message: string }[]>([]);

  const create = useAction(createAgentAction, {
    onError: ({ error }) => {
      setSubAgentErrors(extractSubAgentErrors(error.validationErrors));
    },
    onSuccess: ({ data }) => {
      setSubAgentErrors([]);
      router.push(`/agents/${data.id}`);
    },
  });

  const update = useAction(updateAgentAction, {
    onError: ({ error }) => {
      setSubAgentErrors(extractSubAgentErrors(error.validationErrors));
    },
    onSuccess: ({ data }) => {
      setSubAgentErrors([]);
      router.push(`/agents/${data.agentId}`);
    },
  });

  const isPending = create.isPending || update.isPending;
  const serverError = isEdit ? update.result.serverError : create.result.serverError;

  const form = useForm({
    defaultValues: {
      defaultModelId: resolveModelId(initialAgent?.defaultModelId),
      description: initialAgent?.description ?? "",
      evals:
        initialAgent?.evals.map(
          (
            e,
          ): {
            assertion: FormAssertion;
            expected?: string;
            id?: string;
            input: string;
            name: string;
            scorer: Scorer;
            trials: number;
          } => {
            return {
              assertion: toFormAssertion(e.assertion),
              expected: e.expected,
              id: e.id,
              input: e.input,
              name: e.name,
              scorer: e.scorer,
              trials: e.trials,
            };
          },
        ) ?? [],
      name: initialAgent?.name ?? "",
      subAgents:
        initialAgent?.subAgents.map((s) => {
          return {
            alias: s.alias,
            childAgentId: s.childAgentId,
            descriptionOverride: s.descriptionOverride ?? "",
            permission: s.permission,
          };
        }) ?? [],
      systemPrompt: initialAgent?.systemPrompt ?? "",
      tools: initialToolSelections(initialAgent?.tools),
    },
    onSubmit: ({ value }) => {
      const tools = value.tools
        .filter((entry) => entry.enabled)
        .map((entry) => ({ config: entry.config, toolId: entry.toolId }));

      const input = {
        defaultModelId: value.defaultModelId,
        description: value.description.trim() || undefined,
        evals: value.evals.map((e) => {
          return {
            assertion: e.scorer === "tool-call" ? toServerAssertion(e.assertion) : undefined,
            expected: e.expected?.trim() ? e.expected.trim() : undefined,
            id: e.id,
            input: e.input.trim(),
            name: e.name.trim(),
            scorer: e.scorer,
            trials: e.trials,
          };
        }),
        name: value.name.trim(),
        subAgents: value.subAgents.map((s) => {
          return {
            alias: s.alias.trim(),
            childAgentId: s.childAgentId,
            descriptionOverride: s.descriptionOverride.trim() || undefined,
            permission: s.permission,
          };
        }),
        systemPrompt: value.systemPrompt.trim(),
        tools,
      };

      if (initialAgent) {
        update.execute({ agentId: initialAgent.id, ...input });
      } else {
        create.execute(input);
      }
    },
    validators: {
      onSubmit: formSchema,
    },
  });

  const submissionAttempts = useStore(form.store, (s) => s.submissionAttempts);
  const subAgentDrafts = useStore(form.store, (s) => s.values.subAgents);
  const hasAttempted = submissionAttempts > 0;

  const tabHasError = (tab: TabKey): boolean => {
    if (!hasAttempted) return false;

    if (tab === "sub-agents") {
      return (
        subAgentErrors.length > 0 ||
        TAB_FIELDS[tab].some((key) => {
          const meta = form.state.fieldMeta[key as keyof typeof form.state.fieldMeta];

          return meta && meta.errors.length > 0;
        })
      );
    }

    return TAB_FIELDS[tab].some((key) => {
      const meta = form.state.fieldMeta[key as keyof typeof form.state.fieldMeta];

      return meta && meta.errors.length > 0;
    });
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <Tabs className="flex flex-col" defaultValue="basics">
        <TabsList className="w-full justify-start" variant="line">
          {(["basics", "prompt", "tools", "sub-agents", "evals"] satisfies TabKey[]).map((tab) => {
            const label =
              tab === "basics"
                ? "Basics"
                : tab === "prompt"
                  ? "Prompt"
                  : tab === "tools"
                    ? "Tools"
                    : tab === "sub-agents"
                      ? "Sub-agents"
                      : "Evals";
            const hasError = tabHasError(tab);

            return (
              <TabsTrigger
                aria-label={hasError ? `${label}, has errors` : undefined}
                className="relative"
                key={tab}
                value={tab}
              >
                {label}
                {hasError ? <ErrorDot /> : null}
              </TabsTrigger>
            );
          })}
        </TabsList>

        <TabsContent className="mt-6" value="basics">
          <FieldGroup>
            <form.Field name="name">
              {(field) => {
                const isInvalid =
                  (field.state.meta.isTouched || hasAttempted) && !field.state.meta.isValid;

                return (
                  <Field data-invalid={isInvalid || undefined}>
                    <FieldLabel htmlFor={field.name}>name</FieldLabel>
                    <Input
                      aria-invalid={isInvalid || undefined}
                      id={field.name}
                      maxLength={100}
                      name={field.name}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                      }}
                      placeholder="research assistant"
                      value={field.state.value}
                    />
                    {isInvalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="description">
              {(field) => {
                const isInvalid =
                  (field.state.meta.isTouched || hasAttempted) && !field.state.meta.isValid;

                return (
                  <Field data-invalid={isInvalid || undefined}>
                    <FieldLabel htmlFor={field.name}>description</FieldLabel>
                    <FieldDescription>shown on the agent card. optional.</FieldDescription>
                    <Input
                      aria-invalid={isInvalid || undefined}
                      id={field.name}
                      maxLength={500}
                      name={field.name}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                      }}
                      placeholder="what this agent is good at"
                      value={field.state.value}
                    />
                    {isInvalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="defaultModelId">
              {(field) => {
                const isInvalid =
                  (field.state.meta.isTouched || hasAttempted) && !field.state.meta.isValid;

                return (
                  <Field data-invalid={isInvalid || undefined}>
                    <FieldLabel htmlFor={field.name}>default model</FieldLabel>
                    <FieldDescription>
                      used for the first turn of new conversations. switchable per conversation
                      later.
                    </FieldDescription>
                    <Select
                      name={field.name}
                      onValueChange={(value) => {
                        if (isModelId(value)) field.handleChange(value);
                      }}
                      value={field.state.value}
                    >
                      <SelectTrigger aria-invalid={isInvalid || undefined} id={field.name}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MODEL_GROUPS.map((group) => {
                          return (
                            <SelectGroup key={group.label}>
                              <SelectLabel>{group.label}</SelectLabel>
                              {group.models.map((model) => {
                                const cost = modelOutputCosts[model.id];

                                return (
                                  <SelectItem key={model.id} value={model.id}>
                                    <span className="flex w-full items-center justify-between gap-2">
                                      <span>{model.name}</span>
                                      {cost === undefined ? null : (
                                        <span className="text-muted-foreground text-xs tracking-tight">
                                          {formatModelCost(cost)}
                                        </span>
                                      )}
                                    </span>
                                  </SelectItem>
                                );
                              })}
                            </SelectGroup>
                          );
                        })}
                      </SelectContent>
                    </Select>
                    {isInvalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </Field>
                );
              }}
            </form.Field>
          </FieldGroup>
        </TabsContent>

        <TabsContent className="mt-6" value="prompt">
          <form.Field name="systemPrompt">
            {(field) => {
              const isInvalid =
                (field.state.meta.isTouched || hasAttempted) && !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid || undefined}>
                  <FieldLabel htmlFor={field.name}>system prompt</FieldLabel>
                  <FieldDescription>
                    instructions the model receives at the start of every conversation.
                  </FieldDescription>
                  <Textarea
                    aria-invalid={isInvalid || undefined}
                    className="field-sizing-content min-h-32 resize-none font-mono text-xs"
                    id={field.name}
                    maxLength={20_000}
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value);
                    }}
                    placeholder="you are a helpful assistant..."
                    value={field.state.value}
                  />
                  {isInvalid ? <FieldError errors={field.state.meta.errors} /> : null}
                </Field>
              );
            }}
          </form.Field>
        </TabsContent>

        <TabsContent className="mt-6" value="tools">
          <form.Field mode="array" name="tools">
            {(field) => {
              return (
                <Field>
                  <FieldLabel>tools</FieldLabel>
                  <FieldDescription>
                    pick from the library and configure each tool's behavior.
                  </FieldDescription>
                  <AgentToolPicker
                    onChange={(next) => {
                      field.handleChange(next);
                    }}
                    value={field.state.value}
                  />
                </Field>
              );
            }}
          </form.Field>
        </TabsContent>

        <TabsContent className="mt-6" value="sub-agents">
          <form.Field mode="array" name="subAgents">
            {(field) => {
              return (
                <Field
                  data-invalid={
                    subAgentErrors.length > 0 || field.state.meta.errors.length > 0 || undefined
                  }
                >
                  <FieldLabel>sub-agents</FieldLabel>
                  <FieldDescription>
                    other agents this agent can delegate tasks to as tools.
                  </FieldDescription>
                  <AgentSubagentPicker
                    currentAgentId={initialAgent?.id}
                    onChange={(next) => {
                      setSubAgentErrors([]);
                      field.handleChange(next);
                    }}
                    ownedAgents={ownedAgents}
                    value={field.state.value}
                  />
                  <FieldError errors={[...subAgentErrors, ...field.state.meta.errors]} />
                </Field>
              );
            }}
          </form.Field>
        </TabsContent>

        <TabsContent className="mt-6" value="evals">
          <form.Field mode="array" name="evals">
            {(field) => {
              return (
                <Field>
                  <FieldLabel>evals</FieldLabel>
                  <FieldDescription>
                    test cases for your agent. each eval sends a fixed input and checks the
                    response.
                  </FieldDescription>
                  <AgentEvalPicker
                    agentId={initialAgent?.id}
                    initialRuns={evalRuns}
                    isEdit={isEdit}
                    onChange={(next) => {
                      field.handleChange(next);
                    }}
                    subAgents={subAgentDrafts}
                    value={field.state.value}
                  />
                </Field>
              );
            }}
          </form.Field>
        </TabsContent>
      </Tabs>

      {serverError ? <p className="text-destructive text-sm">{serverError}</p> : null}

      <div className="flex justify-end gap-2">
        <Button
          disabled={isPending}
          onClick={() => {
            router.back();
          }}
          type="button"
          variant="ghost"
        >
          cancel
        </Button>
        <Button disabled={isPending} type="submit">
          {isPending ? "saving..." : isEdit ? "save changes" : "create agent"}
        </Button>
      </div>
    </form>
  );
};
