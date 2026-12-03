"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

export function SheetContent({ title, description, children, className }: { title: ReactNode; description?: string; children: ReactNode; className?: string }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/70" />
      <Dialog.Content className={cn("fixed inset-y-0 right-0 z-[70] flex w-full max-w-md flex-col gap-4 overflow-y-auto border-l border-line-strong bg-card p-6 shadow-2xl", className)}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <Dialog.Title className="font-display text-3xl leading-tight text-parchment">{title}</Dialog.Title>
            <Dialog.Description className={cn("mt-1 text-sm text-body", !description && "sr-only")}>{description ?? title}</Dialog.Description>
          </div>
          <Dialog.Close aria-label="Close panel" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-body hover:bg-walnut hover:text-parchment">
            <X aria-hidden className="h-5 w-5" />
          </Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
