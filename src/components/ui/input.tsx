import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = "text", ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(
      "flex h-11 w-full rounded-[14px] border border-[#E0E4EB] bg-[#F2F4F7] px-3.5 py-2 text-sm text-[#171C26] placeholder:text-[#171C26]/45 transition-colors focus-visible:outline-none focus-visible:border-[#1973E6] focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-[#1973E6]/15 disabled:cursor-not-allowed disabled:opacity-55",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex min-h-[88px] w-full rounded-[14px] border border-[#E0E4EB] bg-[#F2F4F7] px-3.5 py-2.5 text-sm text-[#171C26] placeholder:text-[#171C26]/45 transition-colors focus-visible:outline-none focus-visible:border-[#1973E6] focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-[#1973E6]/15 disabled:cursor-not-allowed disabled:opacity-55",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[12px] bg-gradient-to-r from-[#EEF0F4] via-[#E3E7ED] to-[#EEF0F4]",
        className
      )}
      {...props}
    />
  );
}
