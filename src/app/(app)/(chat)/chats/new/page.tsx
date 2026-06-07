import type { SearchParams } from "nuqs/server";

import { Effect } from "effect";
import { cacheLife, cacheTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import type { ModelOutputCosts } from "@/lib/model-pricing";

import { chatSearchParamsCache } from "@/app/(app)/(chat)/chats/search-params";
import { ChatView } from "@/components/chat-view";
import { FloatingSidebarTrigger } from "@/components/floating-sidebar-trigger";
import { appRuntime } from "@/db/runtime";
import { AgentService } from "@/lib/agents";
import { auth } from "@/lib/auth";
import { ModelPricingService } from "@/lib/model-pricing";

const EMPTY_MODEL_OUTPUT_COSTS: ModelOutputCosts = {};

async function fetchAgents(userId: string) {
  "use cache";

  cacheTag(`agents:${userId}`);
  cacheLife("minutes");

  return appRuntime.runPromise(AgentService.listForUser(userId));
}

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

async function fetchModelOutputCosts() {
  "use cache";

  cacheTag("model-pricing");
  cacheLife("hours");

  return appRuntime.runPromise(
    ModelPricingService.listOutputCosts().pipe(
      Effect.tapError((error) => {
        return Effect.logError("new chat page model-pricing lookup failed", error);
      }),
      Effect.catchTag("DatabaseError", () => {
        return Effect.succeed(EMPTY_MODEL_OUTPUT_COSTS);
      }),
    ),
  );
}

interface Props {
  searchParams: Promise<SearchParams>;
}

export default async function NewChatPage({ searchParams }: Props) {
  const { agent: agentParam } = await chatSearchParamsCache.parse(searchParams);

  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) redirect("/sign-in");

  const [agents, modelOutputCosts] = await Promise.all([
    fetchAgents(session.user.id),
    fetchModelOutputCosts(),
  ]);

  if (agents.length === 0) redirect("/");

  const selectedAgentId = agentParam ?? agents[0].id;
  const agent = await fetchAgent(selectedAgentId, session.user.id);

  const resolvedAgent = agent ?? agents[0];

  return (
    <>
      <FloatingSidebarTrigger />
      <ChatView
        agentId={resolvedAgent.id}
        agentName={resolvedAgent.name}
        agents={agents.map((a) => {
          return { id: a.id, isSystem: a.isSystem, name: a.name };
        })}
        conversationId={null}
        initialMessages={[]}
        modelId={resolvedAgent.defaultModelId}
        modelOutputCosts={modelOutputCosts}
        suggestions={resolvedAgent.suggestions}
      />
    </>
  );
}
