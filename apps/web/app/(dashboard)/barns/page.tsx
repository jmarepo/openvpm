"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Plus, Search, Warehouse } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/common/empty-state";
import { TableSkeleton } from "@/components/common/loading";
import { BARN_LIMITS, canManageBarns } from "@/lib/barns";

export default function BarnsPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const [search, setSearch] = useState("");
  const canManage = canManageBarns(session?.user?.role);
  const {
    data: barns,
    isLoading,
    error,
  } = trpc.barns.list.useQuery({ search: search.trim() || undefined });

  return (
    <div>
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-heading text-xl font-semibold">Barns</h2>
          <p className="text-sm text-muted-foreground">
            Find a barn and see which horses are there
          </p>
        </div>
        {canManage && (
          <Button onClick={() => router.push("/barns/new")}>
            <Plus className="mr-2 h-4 w-4" />
            New barn
          </Button>
        )}
      </div>

      <div className="relative mt-6 sm:max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Search barns"
          placeholder="Search by barn name, address or city"
          value={search}
          maxLength={BARN_LIMITS.search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {error ? (
        <p className="mt-6 text-sm text-destructive">{error.message}</p>
      ) : isLoading ? (
        <TableSkeleton rows={6} cols={4} />
      ) : barns && barns.length > 0 ? (
        <ul className="mt-6 divide-y divide-border rounded-lg border border-border">
          {barns.map((barn) => (
            <li key={barn.id}>
              <Link
                href={`/barns/${barn.id}`}
                className="flex flex-col gap-1 px-4 py-3 hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-primary">
                    {barn.name}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[barn.address, barn.city, barn.state]
                      .filter(Boolean)
                      .join(", ") || "No address"}
                  </span>
                </span>
                <span className="shrink-0 text-sm text-muted-foreground">
                  {barn.patientCount}{" "}
                  {barn.patientCount === 1 ? "patient" : "patients"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          className="mt-6"
          icon={Warehouse}
          title={search.trim() ? "No barns match your search" : "No barns yet"}
          description={
            search.trim()
              ? "Try a different name or city."
              : "Add a barn, then add the horses kept there."
          }
        />
      )}
    </div>
  );
}
