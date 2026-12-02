import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** A native range input: keyboard and screen-reader support for free. */
export const Slider = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type">>(({ className, ...p }, ref) => (
  <input ref={ref} type="range" className={cn("h-2 w-full cursor-pointer appearance-none rounded-full bg-raised accent-teal", className)} {...p} />
));
Slider.displayName = "Slider";
