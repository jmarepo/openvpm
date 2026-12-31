"use client";

import { useParams } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { BarnForm } from "@/components/barns/barn-form";

export default function EditBarnPage() {
  const { id } = useParams<{ id: string }>();
  const { data: barn, error } = trpc.barns.getById.useQuery(
    { id },
    // A background refetch must not replace what is being typed.
    { refetchOnWindowFocus: false },
  );

  return (
    <div className="max-w-2xl">
      <h2 className="font-heading text-xl font-semibold">Edit barn</h2>
      {error ? (
        <p className="mt-4 text-sm text-destructive">{error.message}</p>
      ) : barn ? (
        <BarnForm key={barn.id} barn={barn} />
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">Loading barn...</p>
      )}
    </div>
  );
}
