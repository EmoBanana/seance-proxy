import { ChevronDown } from "lucide-react";
import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const base = "w-full rounded-lg border border-ink-brown bg-soot px-3 text-sm text-parchment placeholder:text-faint disabled:opacity-50";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(base, "h-9", className)} {...p} />);
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(base, "min-h-16 py-2", className)} {...p} />);
Textarea.displayName = "Textarea";

/** A native select with room on both sides: no browser arrow, a chevron 14px from the right edge. `wrapClassName` sizes the wrapper (width, flex). */
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { wrapClassName?: string }>(({ className, wrapClassName, ...p }, ref) => (
  <span className={cn("group/select relative block w-full", wrapClassName)}>
    <select ref={ref} className={cn(base, "h-9 cursor-pointer appearance-none pl-[14px] pr-[38px] leading-normal", className)} {...p} />
    <ChevronDown aria-hidden data-testid="select-chevron" className="pointer-events-none absolute right-[14px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted group-focus-within/select:text-gilt" />
  </span>
));
Select.displayName = "Select";

export const Label = ({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) => <label className={cn("mb-1 block text-xs font-semibold text-body", className)} {...p} />;
