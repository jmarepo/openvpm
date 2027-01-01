"use client";

import Link from "next/link";
import { Warehouse } from "lucide-react";
import { trpc } from "@/lib/trpc";

export function PatientBarnLink({ barnId }: { barnId: string | null }) {
  const { data: barns } = trpc.barns.options.useQuery(undefined, {
    enabled: !!barnId,
  });
  const barn = barns?.find((item) => item.id === barnId);
  if (!barn) return null;

  return (
    <Link
      href={`/barns/${barn.id}`}
      className="mt-1 inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
    >
      <Warehouse className="h-4 w-4" aria-hidden="true" />
      {barn.name}
    </Link>
  );
}
