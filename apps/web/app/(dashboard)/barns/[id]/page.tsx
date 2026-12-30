"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { ActionConfirmationDialog } from "@/components/common/action-confirmation-dialog";
import { AddPatientsToBarn } from "@/components/barns/add-patients";
import { canManageBarns } from "@/lib/barns";
import { PATIENT_SPECIES_EMOJI } from "@/lib/patients/species";

export default function BarnPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const utils = trpc.useUtils();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { data: session } = useSession();
  const canManage = canManageBarns(session?.user?.role);
  const { data: barn, error } = trpc.barns.getById.useQuery({ id });

  const refresh = () =>
    Promise.all([
      utils.barns.invalidate(),
      utils.patients.getById.invalidate(),
    ]);
  const remove = trpc.barns.removePatient.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("Removed from barn");
    },
    onError: (err) => toast.error(err.message),
  });
  const deleteBarn = trpc.barns.delete.useMutation({
    onSuccess: async () => {
      router.push("/barns");
      await utils.barns.list.invalidate();
      await utils.barns.options.invalidate();
      toast.success("Barn deleted");
    },
    onError: (err) => toast.error(err.message),
  });

  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (!barn) {
    return <p className="text-sm text-muted-foreground">Loading barn...</p>;
  }

  const address = [
    barn.address,
    barn.city,
    [barn.state, barn.zip].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-6">
      <Link
        href="/barns"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Barns
      </Link>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 text-sm">
          <h2 className="font-heading text-xl font-semibold">{barn.name}</h2>
          {address && (
            <a
              href={`https://maps.google.com/?q=${encodeURIComponent(address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-primary hover:underline"
            >
              {address}
            </a>
          )}
          {(barn.contactName || barn.contactPhone) && (
            <p>
              {barn.contactName}{" "}
              {barn.contactPhone && (
                <a
                  href={`tel:${barn.contactPhone}`}
                  className="text-primary hover:underline"
                >
                  {barn.contactPhone}
                </a>
              )}
            </p>
          )}
          {barn.accessNotes && (
            <p className="whitespace-pre-wrap text-muted-foreground">
              {barn.accessNotes}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          {canManage && (
            <Button
              variant="outline"
              onClick={() => router.push(`/barns/${id}/edit`)}
            >
              <Pencil className="mr-2 h-4 w-4" />
              Edit barn
            </Button>
          )}
          {session?.user?.role === "admin" && (
            <Button
              variant="outline"
              disabled={deleteBarn.isPending}
              onClick={() => setConfirmingDelete(true)}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Delete barn
            </Button>
          )}
        </div>
      </div>

      <section>
        <h3 className="font-semibold">
          Horses at this barn ({barn.patients.length})
        </h3>
        {barn.patients.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No horses have been added yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
            {barn.patients.map((patient) => (
              <li
                key={patient.id}
                className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <Link
                    href={`/patients/${patient.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {PATIENT_SPECIES_EMOJI[patient.species]} {patient.name}
                  </Link>
                  <p className="text-muted-foreground">
                    {[patient.breed, patient.color].filter(Boolean).join(", ")}
                    {patient.status === "inactive" && " (inactive)"}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div className="sm:text-right">
                    <Link
                      href={`/clients/${patient.clientId}`}
                      className="hover:underline"
                    >
                      {[patient.clientFirstName, patient.clientLastName]
                        .filter(Boolean)
                        .join(" ") || "Owner not listed"}
                    </Link>
                    {patient.clientPhone && (
                      <a
                        href={`tel:${patient.clientPhone}`}
                        className="block text-primary hover:underline"
                      >
                        {patient.clientPhone}
                      </a>
                    )}
                  </div>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending}
                      aria-label={`Remove ${patient.name} from this barn`}
                      onClick={() =>
                        remove.mutate({ barnId: id, patientId: patient.id })
                      }
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage && <AddPatientsToBarn barnId={id} />}

      <ActionConfirmationDialog
        open={confirmingDelete}
        title={`Delete ${barn.name}?`}
        description="Its patients stay in OpenVPM with no barn."
        confirmLabel="Delete barn"
        confirmVariant="destructive"
        isPending={deleteBarn.isPending}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => deleteBarn.mutate({ id })}
      />
    </div>
  );
}
