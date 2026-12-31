"use client";

import { useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BARN_LIMITS } from "@/lib/barns";
import { PATIENT_SPECIES_EMOJI } from "@/lib/patients/species";

export function AddPatientsToBarn({ barnId }: { barnId: string }) {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [allSpecies, setAllSpecies] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const {
    data: candidates,
    isLoading,
    error,
  } = trpc.barns.candidates.useQuery({
    barnId,
    search: search.trim() || undefined,
    allSpecies,
  });
  const add = trpc.barns.addPatients.useMutation({
    onSuccess: async () => {
      setSelected([]);
      setSearch("");
      await Promise.all([
        utils.barns.invalidate(),
        utils.patients.getById.invalidate(),
      ]);
      toast.success("Added to barn");
    },
    onError: (err) => toast.error(err.message),
  });

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );

  return (
    <section className="rounded-lg border border-border p-4">
      <h3 className="font-semibold">Add horses</h3>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          aria-label="Search patients to add"
          placeholder="Search by horse or owner name"
          value={search}
          maxLength={BARN_LIMITS.search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={allSpecies}
            onChange={(e) => setAllSpecies(e.target.checked)}
          />
          Include other species
        </label>
      </div>

      <div className="mt-3 max-h-72 overflow-y-auto">
        {error ? (
          <p className="text-sm text-destructive">{error.message}</p>
        ) : isLoading ? (
          <p className="text-sm text-muted-foreground">Searching...</p>
        ) : candidates && candidates.length > 0 ? (
          candidates.map((patient) => (
            <label
              key={patient.id}
              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted/50"
            >
              <input
                type="checkbox"
                checked={selected.includes(patient.id)}
                onChange={() => toggle(patient.id)}
              />
              <span className="min-w-0">
                <span className="font-medium">
                  {PATIENT_SPECIES_EMOJI[patient.species]} {patient.name}
                </span>
                <span className="block text-muted-foreground">
                  {[patient.clientFirstName, patient.clientLastName]
                    .filter(Boolean)
                    .join(" ") || "Owner not listed"}
                  {patient.currentBarnName &&
                    ` (moves from ${patient.currentBarnName})`}
                </span>
              </span>
            </label>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            No matching patients to add.
          </p>
        )}
      </div>

      <Button
        className="mt-3"
        disabled={
          selected.length === 0 ||
          selected.length > BARN_LIMITS.addAtOnce ||
          add.isPending
        }
        onClick={() => add.mutate({ barnId, patientIds: selected })}
      >
        {add.isPending
          ? "Adding..."
          : `Add ${selected.length || ""} to barn`.replace("  ", " ")}
      </Button>
    </section>
  );
}
