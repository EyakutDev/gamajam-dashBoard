import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = {
  primary: "bg-ink text-paper border-ink hover:bg-ink-soft",
  accent: "bg-accent text-accent-ink border-ink shadow-hard-sm hover:translate-x-px hover:translate-y-px hover:shadow-none",
  outline: "bg-card text-ink border-ink hover:bg-paper",
  ghost: "bg-transparent text-ink border-transparent hover:bg-line",
  danger: "bg-danger text-white border-ink hover:opacity-90",
  pine: "bg-pine text-white border-ink hover:opacity-90",
} as const;

const sizes = {
  sm: "min-h-9 px-3 text-sm",
  md: "min-h-11 px-4 text-[15px]",
  lg: "min-h-12 px-6 text-base",
} as const;

export type ButtonVariant = keyof typeof variants;

export function buttonClass(variant: ButtonVariant = "primary", size: keyof typeof sizes = "md", extra?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border-2 font-semibold transition-all",
    "disabled:cursor-not-allowed disabled:opacity-50",
    variants[variant],
    sizes[size],
    extra,
  );
}

type Props = ComponentProps<"button"> & { variant?: ButtonVariant; size?: keyof typeof sizes };
export function Button({ variant, size, className, type = "button", ...p }: Props) {
  return <button type={type} className={buttonClass(variant, size, className)} {...p} />;
}

type LinkProps = ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: keyof typeof sizes };
export function ButtonLink({ variant, size, className, ...p }: LinkProps) {
  return <Link className={buttonClass(variant, size, className)} {...p} />;
}
