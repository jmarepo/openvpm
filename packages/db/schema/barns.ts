import {
  pgTable,
  uuid,
  varchar,
  text,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { baseColumns } from "./common";
import { practices } from "./practices";

/**
 * A place where patients are kept (a barn, stable or farm). This is separate
 * from `locations`, which are the practice's own branches.
 */
export const barns = pgTable(
  "barns",
  {
    ...baseColumns(),
    practiceId: uuid("practice_id")
      .notNull()
      .references(() => practices.id),
    name: varchar("name", { length: 255 }).notNull(),
    address: text("address"),
    city: varchar("city", { length: 128 }),
    state: varchar("state", { length: 64 }),
    zip: varchar("zip", { length: 16 }),
    contactName: varchar("contact_name", { length: 255 }),
    contactPhone: varchar("contact_phone", { length: 32 }),
    accessNotes: text("access_notes"),
  },
  (table) => ({
    practiceIdUq: uniqueIndex("barns_practice_id_uq").on(
      table.practiceId,
      table.id,
    ),
    practiceIdx: index("barns_practice_idx").on(
      table.practiceId,
      table.deletedAt,
    ),
  }),
);
