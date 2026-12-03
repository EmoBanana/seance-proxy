import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const Card = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => <div className={cn("panel-card p-6", className)} {...p} />;
export const CardTitle = ({ className, ...p }: HTMLAttributes<HTMLHeadingElement>) => <h3 className={cn("engraved text-2xl", className)} {...p} />;
export const CardText = ({ className, ...p }: HTMLAttributes<HTMLParagraphElement>) => <p className={cn("text-sm leading-relaxed text-body", className)} {...p} />;
