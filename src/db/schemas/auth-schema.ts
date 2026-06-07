import { relations } from "drizzle-orm";
import { boolean, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  createdAt: timestamp("created_at").defaultNow().notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  id: text("id").primaryKey(),
  image: text("image"),
  isAnonymous: boolean("is_anonymous").default(false),
  name: text("name").notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => {
      /* @__PURE__ */ return new Date();
    })
    .notNull(),
});

export const session = pgTable(
  "session",
  {
    activeOrganizationId: text("active_organization_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    id: text("id").primaryKey(),
    ipAddress: text("ip_address"),
    token: text("token").notNull().unique(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => {
        /* @__PURE__ */ return new Date();
      })
      .notNull(),
    userAgent: text("user_agent"),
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
      index("session_userId_idx").on(table.userId),
      index("session_activeOrganizationId_idx").on(table.activeOrganizationId),
    ];
  },
);

export const account = pgTable(
  "account",
  {
    accessToken: text("access_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    accountId: text("account_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    id: text("id").primaryKey(),
    idToken: text("id_token"),
    password: text("password"),
    providerId: text("provider_id").notNull(),
    refreshToken: text("refresh_token"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => {
        /* @__PURE__ */ return new Date();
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
    return [index("account_userId_idx").on(table.userId)];
  },
);

export const verification = pgTable(
  "verification",
  {
    createdAt: timestamp("created_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => {
        /* @__PURE__ */ return new Date();
      })
      .notNull(),
    value: text("value").notNull(),
  },
  (table) => {
    return [index("verification_identifier_idx").on(table.identifier)];
  },
);

export const organization = pgTable(
  "organization",
  {
    createdAt: timestamp("created_at").defaultNow().notNull(),
    id: text("id").primaryKey(),
    logo: text("logo"),
    metadata: text("metadata"),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    updatedAt: timestamp("updated_at").$onUpdate(() => {
      /* @__PURE__ */ return new Date();
    }),
  },
  (table) => {
    return [index("organization_slug_idx").on(table.slug)];
  },
);

export const member = pgTable(
  "member",
  {
    createdAt: timestamp("created_at").defaultNow().notNull(),
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(
        () => {
          return organization.id;
        },
        { onDelete: "cascade" },
      ),
    role: text("role").notNull().default("member"),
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
      index("member_organizationId_idx").on(table.organizationId),
      index("member_userId_idx").on(table.userId),
    ];
  },
);

export const invitation = pgTable(
  "invitation",
  {
    createdAt: timestamp("created_at").defaultNow().notNull(),
    email: text("email").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    id: text("id").primaryKey(),
    inviterId: text("inviter_id")
      .notNull()
      .references(
        () => {
          return user.id;
        },
        { onDelete: "cascade" },
      ),
    organizationId: text("organization_id")
      .notNull()
      .references(
        () => {
          return organization.id;
        },
        { onDelete: "cascade" },
      ),
    role: text("role").notNull().default("member"),
    status: text("status").notNull().default("pending"),
  },
  (table) => {
    return [
      index("invitation_organizationId_idx").on(table.organizationId),
      index("invitation_email_idx").on(table.email),
    ];
  },
);

export const userRelations = relations(user, ({ many }) => {
  return {
    accounts: many(account),
    memberships: many(member),
    sentInvitations: many(invitation),
    sessions: many(session),
  };
});

export const sessionRelations = relations(session, ({ one }) => {
  return { user: one(user, { fields: [session.userId], references: [user.id] }) };
});

export const accountRelations = relations(account, ({ one }) => {
  return { user: one(user, { fields: [account.userId], references: [user.id] }) };
});

export const organizationRelations = relations(organization, ({ many }) => {
  return { invitations: many(invitation), members: many(member) };
});

export const memberRelations = relations(member, ({ one }) => {
  return {
    organization: one(organization, {
      fields: [member.organizationId],
      references: [organization.id],
    }),
    user: one(user, { fields: [member.userId], references: [user.id] }),
  };
});

export const invitationRelations = relations(invitation, ({ one }) => {
  return {
    inviter: one(user, { fields: [invitation.inviterId], references: [user.id] }),
    organization: one(organization, {
      fields: [invitation.organizationId],
      references: [organization.id],
    }),
  };
});
