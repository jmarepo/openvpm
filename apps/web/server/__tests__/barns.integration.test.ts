import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import * as schema from "../../../../packages/db/schema/index";
import { exportPracticeData, restorePracticeData } from "@/lib/backup/export";
import { withTenant } from "@/lib/tenant-db";
import { barnsRouter } from "../routers/barns";

// Run against a disposable, migrated database with RLS applied:
//   BARNS_DB_INTEGRATION=1 DATABASE_URL=... vitest run server/__tests__/barns.integration.test.ts
const run = process.env.BARNS_DB_INTEGRATION === "1" ? describe : describe.skip;

run("barns PostgreSQL contract", () => {
  it("assigns, moves, isolates, deletes and backs up", async () => {
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    try {
      const db = drizzle(sql, { schema });
      const [a, b] = await db
        .insert(schema.practices)
        .values([{ name: "Synthetic A" }, { name: "Synthetic B" }])
        .returning();
      const [client] = await db
        .insert(schema.clients)
        .values({
          practiceId: a!.id,
          firstName: "Sam",
          lastName: "Rider",
          phone: "555-0100",
        })
        .returning();
      const [horse] = await db
        .insert(schema.patients)
        .values({
          practiceId: a!.id,
          clientId: client!.id,
          name: "Juniper",
          species: "equine",
        })
        .returning();

      const userIds: Record<string, string> = {};
      for (const practice of [a!, b!]) {
        const [user] = await db
          .insert(schema.users)
          .values({
            practiceId: practice.id,
            name: "Synthetic Admin",
            email: `${practice.id}@example.test`,
            passwordHash: "not-used",
            role: "admin",
          })
          .returning();
        userIds[practice.id] = user!.id;
      }

      await sql`set role openpims_app`;
      // Each call runs in its own tenant transaction, as requests do.
      const as = <T>(
        practiceId: string,
        fn: (caller: ReturnType<typeof barnsRouter.createCaller>) => Promise<T>,
        role = "admin",
      ) =>
        withTenant(db as never, practiceId, (tx) =>
          fn(
            barnsRouter.createCaller({
              db: tx,
              practiceId,
              session: {
                user: { id: userIds[practiceId], role, practiceId },
              },
            } as never),
          ),
        );

      const north = await as(a!.id, (c) => c.create({ name: "North Barn" }));
      const south = await as(a!.id, (c) => c.create({ name: "South Barn" }));
      await as(a!.id, (c) =>
        c.addPatients({ barnId: north.id, patientIds: [horse!.id] }),
      );
      const loaded = await as(a!.id, (c) => c.getById({ id: north.id }));
      expect(loaded.patients).toMatchObject([
        { name: "Juniper", clientPhone: "555-0100" },
      ]);

      // Moving replaces the current barn.
      await as(a!.id, (c) =>
        c.addPatients({ barnId: south.id, patientIds: [horse!.id] }),
      );
      const list = await as(a!.id, (c) => c.list({}));
      expect(list.map((barn) => [barn.name, barn.patientCount])).toEqual([
        ["North Barn", 0],
        ["South Barn", 1],
      ]);

      // Another practice sees and changes nothing.
      expect(await as(b!.id, (c) => c.list({}))).toEqual([]);
      await expect(
        as(b!.id, (c) => c.getById({ id: south.id })),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      const other = await as(b!.id, (c) => c.create({ name: "Other" }));
      await expect(
        as(b!.id, (c) =>
          c.addPatients({ barnId: other.id, patientIds: [horse!.id] }),
        ),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });

      // Viewers are read-only and only admins delete.
      await expect(
        as(a!.id, (c) => c.create({ name: "No" }), "viewer"),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        as(a!.id, (c) => c.delete({ id: south.id }), "front_desk"),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      // Backup round trip keeps the assignment.
      await sql`reset role`;
      const backup = JSON.parse(
        JSON.stringify(
          await exportPracticeData(
            db as never,
            a!.id,
            new Date().toISOString(),
          ),
        ),
      );
      expect(backup.barns).toHaveLength(2);
      await sql`update patients set barn_id = null where id = ${horse!.id}`;
      await sql`delete from barns where practice_id = ${a!.id}`;
      await sql`delete from patients where id = ${horse!.id}`;
      await restorePracticeData(db as never, a!.id, backup);
      const [restored] = await sql`
        select barn_id from patients where id = ${horse!.id}`;
      expect(restored!.barn_id).toBe(south.id);

      await sql`set role openpims_app`;
      await as(a!.id, (c) => c.delete({ id: south.id }));
      await sql`reset role`;
      const [after] = await sql`
        select barn_id from patients where id = ${horse!.id}`;
      expect(after!.barn_id).toBeNull();
    } finally {
      await sql.end();
    }
  }, 60_000);
});
