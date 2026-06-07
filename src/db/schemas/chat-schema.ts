import { relations, sql } from "drizzle-orm";
import {
  bigserial,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import { agent, agentVersion } from "./agent-schema";
import { user } from "./auth-schema";

export const conversation = pgTable(
  "conversation",
  {
    agentId: text("agent_id")
      .notNull()
      .references(
        () => {
          return agent.id;
        },
        { onDelete: "cascade" },
      ),
    agentVersionId: text("agent_version_id").references(
      () => {
        return agentVersion.id;
      },
      {
        onDelete: "set null",
      },
    ),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    id: text("id").primaryKey(),
    kind: text("kind").default("chat").notNull(),
    modelId: text("model_id").notNull(),
    title: text("title").notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => {
        return new Date();
      })
      .notNull(),
    userId: text("user_id")
      .notNull()
      .references(
        () => {
          return user.id;
        },
        { onDelete: "cascade" },
      ),
  },
  (table) => {
    return [
      index("conversation_userId_idx").on(table.userId),
      index("conversation_agentId_idx").on(table.agentId),
      index("conversation_createdAt_idx").on(table.createdAt),
      index("conversation_kind_idx").on(table.kind),
      check("conversation_kind_valid", sql`${table.kind} IN ('chat', 'eval')`),
    ];
  },
);

export const chatEvent = pgTable(
  "chat_event",
  {
    conversationId: text("conversation_id")
      .notNull()
      .references(
        () => {
          return conversation.id;
        },
        { onDelete: "cascade" },
      ),
    costMicrodollars: integer("cost_microdollars"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    eventType: text("event_type").notNull(),
    messageId: text("message_id"),
    modelId: text("model_id"),
    parentToolCallId: text("parent_tool_call_id"),
    payload: jsonb("payload").notNull(),
    role: text("role").notNull(),
    sequence: bigserial("sequence", { mode: "number" }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
  },
  (table) => {
    return [
      primaryKey({ columns: [table.conversationId, table.sequence] }),
      index("chat_event_messageId_idx").on(table.messageId),
      index("chat_event_createdAt_idx").on(table.createdAt),
      index("chat_event_parentToolCallId_idx").on(table.parentToolCallId),
    ];
  },
);

export const conversationRelations = relations(conversation, ({ many, one }) => {
  return {
    agentVersion: one(agentVersion, {
      fields: [conversation.agentVersionId],
      references: [agentVersion.id],
    }),
    events: many(chatEvent),
    user: one(user, { fields: [conversation.userId], references: [user.id] }),
  };
});

export const chatEventRelations = relations(chatEvent, ({ one }) => {
  return {
    conversation: one(conversation, {
      fields: [chatEvent.conversationId],
      references: [conversation.id],
    }),
  };
});
