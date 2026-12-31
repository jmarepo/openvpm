import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { barns, clients, patients } from "@openpims/db";
import { createRouter, protectedProcedure, requireRole } from "../trpc";
import { assertBarnBelongsToPractice } from "../barns";
import { BARN_LIMITS } from "@/lib/barns";

const barnManagerProcedure = protectedProcedure.use(
  requireRole("admin", "veterinarian", "technician", "front_desk"),
);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);

const barnFields = {
  name: z
    .string()
    .trim()
    .min(1, "Barn name is required.")
    .max(BARN_LIMITS.name),
  address: optionalText(BARN_LIMITS.address),
  city: optionalText(BARN_LIMITS.city),
  state: optionalText(BARN_LIMITS.state),
  zip: optionalText(BARN_LIMITS.zip),
  contactName: optionalText(BARN_LIMITS.contactName),
  contactPhone: optionalText(BARN_LIMITS.contactPhone),
  accessNotes: optionalText(BARN_LIMITS.accessNotes),
};

const searchInput = z.string().trim().max(BARN_LIMITS.search).optional();

function containsPattern(value: string) {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

const ownerJoin = (practiceId: string) =>
  and(
    eq(patients.clientId, clients.id),
    eq(clients.practiceId, practiceId),
    isNull(clients.deletedAt),
  );

export const barnsRouter = createRouter({
  list: protectedProcedure
    .input(z.object({ search: searchInput }))
    .query(async ({ ctx, input }) => {
      const pattern = input.search ? containsPattern(input.search) : null;
      return ctx.db
        .select({
          id: barns.id,
          name: barns.name,
          address: barns.address,
          city: barns.city,
          state: barns.state,
          contactName: barns.contactName,
          contactPhone: barns.contactPhone,
          patientCount: sql<number>`count(${patients.id})::int`,
        })
        .from(barns)
        .leftJoin(
          patients,
          and(
            eq(patients.barnId, barns.id),
            eq(patients.practiceId, ctx.practiceId),
            isNull(patients.deletedAt),
            ne(patients.status, "deceased"),
          ),
        )
        .where(
          and(
            eq(barns.practiceId, ctx.practiceId),
            isNull(barns.deletedAt),
            pattern
              ? or(
                  sql`${barns.name} ilike ${pattern}`,
                  sql`${barns.city} ilike ${pattern}`,
                  sql`${barns.address} ilike ${pattern}`,
                )
              : undefined,
          ),
        )
        .groupBy(barns.id)
        .orderBy(asc(barns.name), asc(barns.id));
    }),

  /** Names only, for the barn dropdown on patient screens. */
  options: protectedProcedure.query(async ({ ctx }) =>
    ctx.db
      .select({ id: barns.id, name: barns.name })
      .from(barns)
      .where(and(eq(barns.practiceId, ctx.practiceId), isNull(barns.deletedAt)))
      .orderBy(asc(barns.name), asc(barns.id)),
  ),

  getById: protectedProcedure
    .input(z.object({ id: z.string().guid() }))
    .query(async ({ ctx, input }) => {
      const [barn] = await ctx.db
        .select()
        .from(barns)
        .where(
          and(
            eq(barns.id, input.id),
            eq(barns.practiceId, ctx.practiceId),
            isNull(barns.deletedAt),
          ),
        )
        .limit(1);
      if (!barn) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Barn not found" });
      }
      const residents = await ctx.db
        .select({
          id: patients.id,
          name: patients.name,
          species: patients.species,
          breed: patients.breed,
          color: patients.color,
          status: patients.status,
          clientId: patients.clientId,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          clientPhone: clients.phone,
        })
        .from(patients)
        .leftJoin(clients, ownerJoin(ctx.practiceId))
        .where(
          and(
            eq(patients.practiceId, ctx.practiceId),
            eq(patients.barnId, input.id),
            isNull(patients.deletedAt),
            ne(patients.status, "deceased"),
          ),
        )
        .orderBy(asc(patients.name), asc(patients.id));
      return { ...barn, patients: residents };
    }),

  /** Patients that can be added to a barn, with their current barn if any. */
  candidates: barnManagerProcedure
    .input(
      z.object({
        barnId: z.string().guid(),
        search: searchInput,
        allSpecies: z.boolean().default(false),
      }),
    )
    .query(async ({ ctx, input }) => {
      const pattern = input.search ? containsPattern(input.search) : null;
      return ctx.db
        .select({
          id: patients.id,
          name: patients.name,
          species: patients.species,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          currentBarnName: barns.name,
        })
        .from(patients)
        .leftJoin(clients, ownerJoin(ctx.practiceId))
        .leftJoin(
          barns,
          and(
            eq(patients.barnId, barns.id),
            eq(barns.practiceId, ctx.practiceId),
          ),
        )
        .where(
          and(
            eq(patients.practiceId, ctx.practiceId),
            isNull(patients.deletedAt),
            ne(patients.status, "deceased"),
            sql`${patients.barnId} is distinct from ${input.barnId}`,
            input.allSpecies ? undefined : eq(patients.species, "equine"),
            pattern
              ? or(
                  sql`${patients.name} ilike ${pattern}`,
                  sql`concat_ws(' ', ${clients.firstName}, ${clients.lastName}) ilike ${pattern}`,
                )
              : undefined,
          ),
        )
        .orderBy(asc(patients.name), asc(patients.id))
        .limit(50);
    }),

  create: barnManagerProcedure
    .input(z.object(barnFields))
    .mutation(async ({ ctx, input }) => {
      const [barn] = await ctx.db
        .insert(barns)
        .values({ ...input, practiceId: ctx.practiceId })
        .returning();
      return barn!;
    }),

  update: barnManagerProcedure
    .input(z.object({ id: z.string().guid(), ...barnFields }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      const [barn] = await ctx.db
        .update(barns)
        .set(data)
        .where(
          and(
            eq(barns.id, id),
            eq(barns.practiceId, ctx.practiceId),
            isNull(barns.deletedAt),
          ),
        )
        .returning();
      if (!barn) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Barn not found" });
      }
      return barn;
    }),

  delete: protectedProcedure
    .use(requireRole("admin"))
    .input(z.object({ id: z.string().guid() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        await assertBarnBelongsToPractice(tx, ctx.practiceId, input.id, true);
        await tx
          .update(patients)
          .set({ barnId: null })
          .where(
            and(
              eq(patients.practiceId, ctx.practiceId),
              eq(patients.barnId, input.id),
              isNull(patients.deletedAt),
            ),
          );
        await tx
          .update(barns)
          .set({ deletedAt: new Date() })
          .where(
            and(eq(barns.id, input.id), eq(barns.practiceId, ctx.practiceId)),
          );
      });
      return { success: true };
    }),

  addPatients: barnManagerProcedure
    .input(
      z.object({
        barnId: z.string().guid(),
        patientIds: z
          .array(z.string().guid())
          .min(1)
          .max(BARN_LIMITS.addAtOnce),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const ids = [...new Set(input.patientIds)];
      await ctx.db.transaction(async (tx) => {
        await assertBarnBelongsToPractice(
          tx,
          ctx.practiceId,
          input.barnId,
          true,
        );
        const updated = await tx
          .update(patients)
          .set({ barnId: input.barnId })
          .where(
            and(
              eq(patients.practiceId, ctx.practiceId),
              inArray(patients.id, ids),
              isNull(patients.deletedAt),
              ne(patients.status, "deceased"),
            ),
          )
          .returning({ id: patients.id });
        // All or nothing: a throw here rolls the whole assignment back.
        if (updated.length !== ids.length) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "One or more patients could not be added.",
          });
        }
      });
      return { added: ids.length };
    }),

  removePatient: barnManagerProcedure
    .input(
      z.object({
        barnId: z.string().guid(),
        patientId: z.string().guid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [patient] = await ctx.db
        .update(patients)
        .set({ barnId: null })
        .where(
          and(
            eq(patients.id, input.patientId),
            eq(patients.practiceId, ctx.practiceId),
            eq(patients.barnId, input.barnId),
            isNull(patients.deletedAt),
          ),
        )
        .returning({ id: patients.id });
      if (!patient) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "That patient is no longer at this barn.",
        });
      }
      return { success: true };
    }),
});
