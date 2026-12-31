import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { describe, expect, it, vi } from "vitest";
import * as schema from "../../../../packages/db/schema/index";
import { withTenant } from "@/lib/tenant-db";
import { appRouter } from "../routers/_app";

// Run against a disposable, migrated database with RLS applied:
//   STREAMLINED_VISIT_DB_INTEGRATION=1 DATABASE_URL=... vitest run server/__tests__/streamlined-visit.integration.test.ts
vi.stubEnv("AMBULATORY_WORKSPACE_ENABLED", "true");
const run =
  process.env.STREAMLINED_VISIT_DB_INTEGRATION === "1"
    ? describe
    : describe.skip;

run("streamlined field visit PostgreSQL contract", () => {
  it("finishes without a handoff and still takes payment", async () => {
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    try {
      const db = drizzle(sql, { schema });
      const settings = (streamlinedFieldVisit: boolean) => ({
        ambulatoryWorkspace: { enabled: true, streamlinedFieldVisit },
      });
      const [practice] = await db
        .insert(schema.practices)
        .values({ name: "Synthetic Equine", settings: settings(true) })
        .returning();
      const practiceId = practice!.id;
      await db
        .insert(schema.locations)
        .values({ practiceId, name: "Main", isDefault: true });
      const [user] = await db
        .insert(schema.users)
        .values({
          practiceId,
          name: "Synthetic Vet",
          email: `${practiceId}@example.test`,
          passwordHash: "not-used",
          role: "admin",
          isVeterinarian: true,
        })
        .returning();
      const [client] = await db
        .insert(schema.clients)
        .values({ practiceId, firstName: "Sam", lastName: "Rider" })
        .returning();
      const [horse] = await db
        .insert(schema.patients)
        .values({
          practiceId,
          clientId: client!.id,
          name: "Juniper",
          species: "equine",
        })
        .returning();

      await sql`set role openpims_app`;
      const as = <T>(
        fn: (caller: ReturnType<typeof appRouter.createCaller>) => Promise<T>,
      ) =>
        withTenant(db as never, practiceId, (tx) =>
          fn(
            appRouter.createCaller({
              db: tx,
              practiceId,
              session: {
                user: {
                  id: user!.id,
                  email: user!.email,
                  name: user!.name,
                  role: "admin",
                  practiceId,
                },
              },
            } as never),
          ),
        );

      const { appointment } = await as((c) =>
        c.appointments.startFieldVisit({ patientId: horse!.id }),
      );
      const invoice = await as((c) =>
        c.billing.createInvoice({
          appointmentId: appointment.id,
          clientId: client!.id,
          patientId: horse!.id,
          isEstimate: false,
          items: [
            {
              description: "Chiropractic adjustment",
              itemType: "service",
              quantity: 1,
              unitPrice: "85.00",
            },
          ],
        }),
      );
      await as((c) =>
        c.appointments.finishFieldVisit({ appointmentId: appointment.id }),
      );
      // Turning the option off must not strand an unpaid streamlined visit.
      await sql`reset role`;
      await db.update(schema.practices).set({ settings: settings(false) });
      await sql`set role openpims_app`;
      await as((c) =>
        c.billing.updateInvoiceStatus({ id: invoice.id, status: "sent" }),
      );
      const { total } = await as((c) =>
        c.billing.getInvoice({ id: invoice.id }),
      );
      await as((c) =>
        c.billing.recordPayment({
          invoiceId: invoice.id,
          operationId: crypto.randomUUID(),
          amount: total,
          method: "check",
        }),
      );
      const paid = await as((c) => c.billing.getInvoice({ id: invoice.id }));
      expect(paid.status).toBe("paid");

      // The next call to this horse starts a new visit.
      await sql`reset role`;
      await db.update(schema.practices).set({ settings: settings(true) });
      await sql`set role openpims_app`;
      const next = await as((c) =>
        c.appointments.startFieldVisit({ patientId: horse!.id }),
      );
      expect(next.appointment.id).not.toBe(appointment.id);
    } finally {
      await sql.end();
    }
  }, 60_000);
});
