import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-teal",
  {
    variants: {
      variant: {
        primary: "bg-teal text-bg hover:bg-teal/90",
        secondary: "border border-line bg-raised text-ink hover:bg-line",
        ghost: "text-muted hover:bg-raised hover:text-ink",
        danger: "border border-red/60 text-red hover:bg-red-soft",
      },
      size: { sm: "h-8 px-3", md: "h-10 px-4", icon: "h-9 w-9" },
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
