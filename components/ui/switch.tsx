"use client";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from "react";
import { cn } from "@/lib/utils";

export const Switch = forwardRef<ElementRef<typeof SwitchPrimitive.Root>, ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>>(({ className, ...p }, ref) => (
  <SwitchPrimitive.Root ref={ref} className={cn("inline-flex h-7 w-[52px] shrink-0 items-center rounded-full border border-brass-edge bg-walnut transition-colors data-[state=checked]:border-ecto data-[state=checked]:bg-[#1e4d3a] disabled:opacity-50", className)} {...p}>
    <SwitchPrimitive.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-parchment shadow transition-transform data-[state=checked]:translate-x-[28px]" />
  </SwitchPrimitive.Root>
));
Switch.displayName = "Switch";
