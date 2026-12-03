import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Pill buttons, 36px high. primary = brass, secondary = brass outline, approve = ecto, danger = red outline, paper = on parchment. */
export const buttonVariants = cva(
  "inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-[13px] font-bold [&_svg]:h-3.5 [&_svg]:w-3.5 no-underline transition-colors disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-brass-light text-card shadow-[inset_0_-2px_0_rgba(0,0,0,.25),0_0_0_1px_#F4D58D] hover:bg-gilt hover:text-card",
        secondary: "border border-brass bg-transparent text-gilt hover:bg-walnut hover:text-gilt",
        approve: "bg-ecto text-soot shadow-[0_0_18px_rgba(139,255,203,.35)] hover:bg-[#b4ffdf] hover:text-soot",
        danger: "border border-possessed bg-transparent text-possessed-text hover:bg-red-soft hover:text-possessed-text",
        ghost: "border border-brass-edge bg-transparent text-body hover:bg-walnut hover:text-parchment",
        paper: "border border-ink-brown bg-transparent text-ink-brown hover:bg-[#d9cdb0] hover:text-ink-brown",
      },
      size: { sm: "px-3.5", md: "px-3.5", icon: "w-9 px-0" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, type, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp ref={ref} {...(asChild ? {} : { type: type ?? "button" })} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = "Button";
