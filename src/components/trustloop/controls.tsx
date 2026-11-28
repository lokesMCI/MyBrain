import { useId, type ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
export function Sheet({
  title,
  open,
  onClose,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex items-center justify-between gap-4 py-2 text-sm">
      <span className="min-w-0">{label}</span>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
    </label>
  );
}
export function CheckRow({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex items-start gap-3 py-2 text-sm">
      <Checkbox
        id={id}
        className="mt-0.5 shrink-0"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(v) => onChange(v === true)}
      />
      <span className="min-w-0">{label}</span>
    </label>
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "red" | "amber" | "blue";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold",
        {
          neutral: "bg-secondary text-muted-foreground",
          green: "bg-cue-opportunity/10 text-cue-opportunity",
          red: "bg-cue-scam/10 text-cue-scam",
          amber: "bg-cue-compliance/10 text-cue-compliance",
          blue: "bg-cue-tone/10 text-cue-tone",
        }[tone],
      )}
    >
      {children}
    </span>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
export function Meter({
  value,
  tone = "accent",
}: {
  value: number;
  tone?: "accent" | "primary" | "red";
}) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-secondary">
      <progress
        className={cn(
          "trust-meter block h-2 w-full",
          tone === "red" ? "text-cue-scam" : tone === "primary" ? "text-primary" : "text-accent",
        )}
        max={100}
        value={Math.min(100, Math.max(0, value))}
      />
    </div>
  );
}
export const selectClass = "w-full rounded-lg border bg-card px-3 py-2 text-sm text-foreground";
