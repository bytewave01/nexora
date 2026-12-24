import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[12px] text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1973E6]/40 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.99] cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#003579] text-white shadow-[0_2px_10px_-2px_rgba(0,53,121,0.38)] hover:bg-[#04489F] hover:shadow-[0_6px_18px_-4px_rgba(0,53,121,0.42)]",
        gradient:
          "bg-gradient-to-r from-[#003579] via-[#0C5BC0] to-[#1973E6] text-white shadow-[0_4px_16px_-4px_rgba(25,115,230,0.48)] hover:brightness-105",
        secondary:
          "bg-[#F2F4F7] text-[#003579] border border-[#DDE1E9] hover:bg-[#E7EBF1]",
        outline:
          "border border-[#D4D9E2] bg-white text-[#171C26] hover:bg-[#F7F8FA] hover:border-[#BFC6D2]",
        ghost: "text-[#545963] hover:bg-[#F2F4F7] hover:text-[#003579]",
        danger:
          "bg-rose-600 text-white hover:bg-rose-700 shadow-[0_4px_14px_-4px_rgba(225,29,72,0.4)]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8.5 rounded-[10px] px-3 text-xs",
        lg: "h-12 rounded-[14px] px-6 text-[15px]",
        icon: "h-9 w-9 rounded-[10px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";

export { buttonVariants };
