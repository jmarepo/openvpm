import { BarnForm } from "@/components/barns/barn-form";

export default function NewBarnPage() {
  return (
    <div className="max-w-2xl">
      <h2 className="font-heading text-xl font-semibold">New barn</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Save the barn, then add its horses.
      </p>
      <BarnForm />
    </div>
  );
}
