import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition-colors",
  {
    variants: {
      variant: {
        default: "bg-[#F2F4F7] text-[#003579] border border-[#DADFE7]",
        gradient:
          "bg-[#EEF4FC] text-[#003579] border border-[#C7DAFA]",
        success: "bg-emerald-50 text-emerald-700 border border-emerald-200/80",
        warning: "bg-amber-50 text-amber-800 border border-amber-200/80",
        danger: "bg-rose-50 text-rose-700 border border-rose-200/80",
        muted: "bg-[#F2F4F7] text-[#545963] border border-[#DDE1E9]",
        dark: "bg-[#003579] text-white border border-[#003579]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
