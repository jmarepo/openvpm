import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import { barns } from "@openpims/db";
import type { Database } from "@openpims/db/client";

/**
 * Confirm a barn is live and belongs to this practice. Inside a transaction,
 * `lock` holds the row so it cannot be deleted while patients are assigned.
 */
export async function assertBarnBelongsToPractice(
  db: Pick<Database, "select">,
  practiceId: string,
  barnId: string,
  lock = false,
) {
  const query = db
    .select({ id: barns.id })
    .from(barns)
    .where(
      and(
        eq(barns.id, barnId),
        eq(barns.practiceId, practiceId),
        isNull(barns.deletedAt),
      ),
    )
    .limit(1);
  const [barn] = await (lock ? query.for("update") : query);
  if (!barn) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Barn not found" });
  }
}
