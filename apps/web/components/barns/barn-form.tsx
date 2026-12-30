"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BARN_LIMITS, canManageBarns } from "@/lib/barns";

const FIELDS = [
  { key: "name", label: "Barn name *" },
  { key: "address", label: "Street address" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "zip", label: "ZIP code" },
  { key: "contactName", label: "Barn contact" },
  { key: "contactPhone", label: "Contact phone" },
] as const;

type FieldKey = (typeof FIELDS)[number]["key"] | "accessNotes";

export function BarnForm({
  barn,
}: {
  barn?: { id: string } & Partial<Record<FieldKey, string | null>>;
}) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const { data: session, status } = useSession();
  const [form, setForm] = useState<Record<FieldKey, string>>({
    name: barn?.name ?? "",
    address: barn?.address ?? "",
    city: barn?.city ?? "",
    state: barn?.state ?? "",
    zip: barn?.zip ?? "",
    contactName: barn?.contactName ?? "",
    contactPhone: barn?.contactPhone ?? "",
    accessNotes: barn?.accessNotes ?? "",
  });

  const options = {
    onSuccess: async (saved: { id: string }) => {
      await utils.barns.invalidate();
      toast.success("Barn saved");
      router.push(`/barns/${saved.id}`);
    },
    onError: (error: { message: string }) => toast.error(error.message),
  };
  const create = trpc.barns.create.useMutation(options);
  const update = trpc.barns.update.useMutation(options);
  const saving = create.isPending || update.isPending;

  if (status !== "loading" && !canManageBarns(session?.user?.role)) {
    return (
      <p className="mt-4 text-sm text-muted-foreground">
        Your role can view barns but not change them.
      </p>
    );
  }

  const set = (key: FieldKey, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (barn) update.mutate({ id: barn.id, ...form });
        else create.mutate(form);
      }}
    >
      {FIELDS.map(({ key, label }) => (
        <div key={key}>
          <label className="text-sm font-medium" htmlFor={key}>
            {label}
          </label>
          <Input
            id={key}
            value={form[key]}
            maxLength={BARN_LIMITS[key]}
            required={key === "name"}
            onChange={(e) => set(key, e.target.value)}
            className="mt-1"
          />
        </div>
      ))}
      <div>
        <label className="text-sm font-medium" htmlFor="accessNotes">
          Access notes
        </label>
        <textarea
          id="accessNotes"
          rows={3}
          value={form.accessNotes}
          maxLength={BARN_LIMITS.accessNotes}
          placeholder="Gate code, parking, where to check in"
          onChange={(e) => set("accessNotes", e.target.value)}
          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div className="flex gap-3 pt-2">
        <Button type="submit" disabled={saving || !form.name.trim()}>
          {saving ? "Saving..." : "Save barn"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push(barn ? `/barns/${barn.id}` : "/barns")}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
