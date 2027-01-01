"use client";

import { trpc } from "@/lib/trpc";

export function BarnSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (barnId: string) => void;
}) {
  const { data: barns, isLoading, error } = trpc.barns.options.useQuery();

  return (
    <div>
      <label className="text-sm font-medium" htmlFor="barnId">
        Barn
      </label>
      <select
        id="barnId"
        value={value}
        disabled={!barns}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <option value="">{isLoading ? "Loading barns..." : "No barn"}</option>
        {barns?.map((barn) => (
          <option key={barn.id} value={barn.id}>
            {barn.name}
          </option>
        ))}
      </select>
      {error && (
        <p className="mt-1 text-sm text-destructive">
          Unable to load barns. The patient&apos;s barn will not change.
        </p>
      )}
    </div>
  );
}
