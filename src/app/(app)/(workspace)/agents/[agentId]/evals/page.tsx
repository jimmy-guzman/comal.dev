import { Effect } from "effect";
import { cacheLife, cacheTag } from "next/cache";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import type { Scorer } from "@/lib/eval-input-schema";

import { AgentEvalsForm } from "@/components/agent-evals-form";
import { EvalTrendChart } from "@/components/eval-trend-chart";
import { appRuntime } from "@/db/runtime";
import { AgentService } from "@/lib/agents";
import { auth } from "@/lib/auth";
import { EvalService } from "@/lib/evals";

async function fetchAgent(agentId: string, userId: string) {
  "use cache";

  cacheTag(`agent:${agentId}`);
  cacheLife("minutes");

  return appRuntime.runPromise(
    AgentService.getForUser(agentId, userId).pipe(
      Effect.catchTag("AgentNotFoundError", () => {
        return Effect.succeed(null);
      }),
    ),
  );
}

interface Props {
  params: Promise<{ agentId: string }>;
}

export default async function AgentEvalsPage({ params }: Props) {
  const { agentId } = await params;

  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) redirect("/sign-in");

  const agent = await fetchAgent(agentId, session.user.id);

  if (!agent) notFound();

  const [evalRuns, trend] = await Promise.all([
    appRuntime.runPromise(EvalService.listRunsForAgent(agentId)),
    appRuntime.runPromise(EvalService.getScoreTrend(agentId)),
  ]);

  return (
    <div className="pb-safe-or-8 mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col gap-8 p-4 sm:p-8">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">evals</h2>
        <p className="text-muted-foreground text-sm">
          test cases that run against your agent automatically.
        </p>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">score trend</h2>
        <EvalTrendChart trend={trend} />
      </section>
      <section className="flex w-full max-w-2xl flex-col gap-3">
        <h2 className="text-lg font-medium">suite</h2>
        <AgentEvalsForm
          agentId={agentId}
          evalRuns={evalRuns}
          initialEvals={agent.evals.map((e) => {
            return {
              ...e,
              assertion: e.assertion ?? undefined,
              expected: e.expected ?? undefined,
              scorer: e.scorer as Scorer,
            };
          })}
          readOnly={agent.isSystem}
          subAgents={agent.subAgents}
        />
      </section>
    </div>
  );
}
