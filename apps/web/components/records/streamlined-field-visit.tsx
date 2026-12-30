"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Camera, ClipboardList, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PatientBarnLink } from "@/components/barns/patient-barn-link";
import { AmbulatorySoapCard } from "@/components/records/ambulatory-soap-card";
import { CapturePhotos } from "@/components/records/capture-photos";
import { trpc } from "@/lib/trpc";

const MAX_PHOTO_EDGE = 2400;

/** Phone photos are often too large to upload; keep a paper form readable. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(
    1,
    MAX_PHOTO_EDGE / Math.max(image.width, image.height),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Unreadable photo"))),
      "image/jpeg",
      0.85,
    ),
  );
}

function VisitPhotos({
  patientId,
  appointmentId,
  visitOpen,
}: {
  patientId: string;
  appointmentId: string;
  visitOpen: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const photos = trpc.records.listPatientFiles.useQuery(
    { patientId, appointmentId },
    // Photos sent from a second phone appear without a reload.
    { refetchInterval: visitOpen ? 10_000 : false },
  );

  async function upload(files: File[]) {
    setUploading(true);
    try {
      for (const file of files) {
        const body = new FormData();
        body.append("file", await shrinkPhoto(file), "visit-photo.jpg");
        body.append("category", "patient-photos");
        body.append("patientId", patientId);
        body.append("appointmentId", appointmentId);
        const response = await fetch("/api/upload", {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
          body,
        });
        if (!response.ok) {
          const detail = await response.json().catch(() => null);
          throw new Error(detail?.error ?? "Upload failed");
        }
      }
      toast.success("Photo saved to this visit");
    } catch (error) {
      toast.error(
        `${error instanceof Error ? error.message : "Upload failed"}. Please take or choose the photo again.`,
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
      void photos.refetch();
    }
  }

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="font-semibold">Photos</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Photograph the treatment form and anything else from this visit.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) =>
          void upload(Array.from(event.target.files ?? []))
        }
      />
      {visitOpen && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Camera className="mr-2 h-4 w-4" />
            )}
            {uploading ? "Saving photo..." : "Add photo"}
          </Button>
          <CapturePhotos
            patientId={patientId}
            appointmentId={appointmentId}
          />
        </div>
      )}
      {photos.error ? (
        <p className="mt-3 text-sm text-destructive">{photos.error.message}</p>
      ) : photos.data?.length ? (
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {photos.data.map((photo) => (
            <a
              key={photo.id}
              href={photo.fileUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.fileUrl}
                alt={photo.fileName}
                className="aspect-square w-full rounded-md border border-border object-cover"
              />
            </a>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No photos yet.</p>
      )}
    </section>
  );
}

export function StreamlinedFieldVisit({
  appointmentId,
  patientId,
  patient,
  clientName,
  visitTime,
  status,
  canWriteSoap,
  canBill,
  linkedSoapCount,
  invoice,
  invoiceReady,
  chargesDirty,
  chargeCapture,
}: {
  appointmentId: string;
  patientId: string;
  patient:
    | {
        name: string;
        barnId: string | null;
        allergies: Array<{ id: string; allergen: string; severity: string }>;
      }
    | undefined;
  clientName: string;
  visitTime: string;
  status: string;
  canWriteSoap: boolean;
  canBill: boolean;
  linkedSoapCount: number;
  invoice: { id: string; status: string } | null;
  invoiceReady: boolean;
  chargesDirty: boolean;
  chargeCapture: ReactNode;
}) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [notesDirty, setNotesDirty] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const visitOpen = status === "in_exam";
  const draft = trpc.records.getSoapDraft.useQuery(
    { patientId, appointmentId },
    { enabled: visitOpen && canWriteSoap && linkedSoapCount === 0 },
  );
  const finalizeSoap = trpc.records.finalizeSoapNote.useMutation();
  const finishVisit = trpc.appointments.finishFieldVisit.useMutation();
  const setInvoiceStatus = trpc.billing.updateInvoiceStatus.useMutation();
  const draftStateUnknown =
    visitOpen && canWriteSoap && linkedSoapCount === 0 && !draft.isSuccess;

  async function finish() {
    setFinishing(true);
    try {
      if (visitOpen) {
        // Sign a saved note now, because it cannot be edited after checkout.
        if (canWriteSoap && linkedSoapCount === 0 && draft.data) {
          await finalizeSoap.mutateAsync({
            patientId,
            appointmentId,
            noteId: draft.data.id,
            expectedRevision: draft.data.revision,
          });
        }
        await finishVisit.mutateAsync({ appointmentId });
      }
      if (invoice && canBill && invoice.status === "draft") {
        await setInvoiceStatus.mutateAsync({ id: invoice.id, status: "sent" });
      }
      await Promise.all([
        utils.appointments.invalidate(),
        utils.encounters.invalidate(),
        utils.billing.invalidate(),
        utils.dashboard.invalidate(),
      ]);
      router.push(
        invoice && canBill ? `/billing?expand=${invoice.id}` : "/schedule",
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to finish the visit",
      );
      await utils.appointments.invalidate();
      setFinishing(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link
        href="/schedule"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to schedule
      </Link>

      <header className="rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold">
            {patient?.name ?? "Field visit"}
          </h1>
          {!visitOpen && <Badge variant="outline">Visit finished</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          {clientName}, {visitTime}
        </p>
        <PatientBarnLink barnId={patient?.barnId ?? null} />
        {patient?.allergies.length ? (
          <p role="alert" className="mt-2 text-sm font-medium text-destructive">
            Allergies:{" "}
            {patient.allergies
              .map((item) => `${item.allergen} (${item.severity})`)
              .join(", ")}
          </p>
        ) : null}
        <Button size="sm" variant="outline" className="mt-3" asChild>
          <Link href={`/patients/${patientId}`}>
            <ClipboardList className="mr-2 h-4 w-4" />
            Open patient chart
          </Link>
        </Button>
      </header>

      <VisitPhotos
        patientId={patientId}
        appointmentId={appointmentId}
        visitOpen={visitOpen}
      />

      <details className="rounded-lg border border-border bg-card">
        <summary className="cursor-pointer p-4 font-semibold">
          SOAP notes (optional)
          {linkedSoapCount > 0
            ? ", signed"
            : draft.data
              ? ", draft saved"
              : ""}
        </summary>
        <AmbulatorySoapCard
          patientId={patientId}
          appointmentId={appointmentId}
          canWrite={canWriteSoap}
          visitOpen={visitOpen}
          linkedSoapCount={linkedSoapCount}
          onDirtyChange={setNotesDirty}
        />
      </details>

      {canBill ? (
        chargeCapture
      ) : (
        <p className="rounded-lg border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
          Charges and payments need an Admin or Front Desk login. Ask an
          administrator to change your role if you bill your own visits.
        </p>
      )}

      {(chargesDirty || notesDirty) && (
        <p className="text-sm text-destructive">
          Save your {chargesDirty ? "charges" : "notes"} before finishing.
        </p>
      )}
      <Button
        size="lg"
        disabled={
          finishing ||
          chargesDirty ||
          notesDirty ||
          !invoiceReady ||
          draftStateUnknown
        }
        onClick={() => void finish()}
      >
        {finishing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {invoice && canBill
          ? visitOpen
            ? "Finish visit and take payment"
            : "Open invoice"
          : visitOpen
            ? "Finish visit without charges"
            : "Back to schedule"}
      </Button>
      {visitOpen && (
        <p className="text-xs text-muted-foreground">
          Finishing locks the invoice charges and signs any saved SOAP draft.
        </p>
      )}
    </div>
  );
}
