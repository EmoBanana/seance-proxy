"use client";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { NewLineForm, type NewLineFormProps } from "./new-line-form";

export function NewLineSheet({ open, onOpenChange, ...form }: { open: boolean; onOpenChange(o: boolean): void } & NewLineFormProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Patch a line" description="Who may ask whom, what can come back, and how much.">
        <NewLineForm {...form} />
      </SheetContent>
    </Sheet>
  );
}
