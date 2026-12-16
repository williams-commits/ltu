import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "ui-badge inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.07em]",
  {
    variants: {
      variant: {
        default: "border-[#42d5eb40] bg-[#42d5eb12] text-[var(--accent)]",
        success: "border-[#16c78440] bg-[#16c78412] text-[var(--success)]",
        muted: "border-[var(--divider)] bg-[var(--surface-raised)] text-[var(--text-secondary)]",
        danger: "border-[#f0446840] bg-[#f0446812] text-[var(--danger)]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ className, variant }))} {...props} />;
}

export { Badge, badgeVariants };
