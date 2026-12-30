import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[var(--border-subtle)] bg-primary/15 text-primary',
        secondary: 'border-border bg-[var(--surface-high)] text-muted-foreground',
        outline: 'border-border bg-transparent text-foreground',
        success: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
        warning: 'border-amber-400/40 bg-amber-400/15 text-amber-200',
        destructive: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        gold: 'border-[var(--border-subtle)] bg-[var(--secondary-container)] text-[var(--on-secondary-container)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

/**
 * 语义状态标签组件
 */
function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
