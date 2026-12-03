import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const Card = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => <div className={cn("panel-card px-4 py-3.5", className)} {...p} />;
export const CardTitle = ({ className, ...p }: HTMLAttributes<HTMLHeadingElement>) => <h3 className={cn("engraved text-base", className)} {...p} />;
export const CardText = ({ className, ...p }: HTMLAttributes<HTMLParagraphElement>) => <p className={cn("text-[13px] leading-relaxed text-body", className)} {...p} />;
