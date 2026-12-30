import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-[13px] font-semibold transition-all duration-150 cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-45 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-[linear-gradient(135deg,var(--primary)_0%,var(--accent-gold)_100%)] text-primary-foreground border border-[var(--border-subtle)] shadow-[0_8px_24px_-6px_color-mix(in_srgb,var(--primary)_42%,transparent)] hover:brightness-105',
        secondary:
          'bg-[var(--surface-high)] text-foreground border border-border hover:bg-[var(--surface-highest)] hover:border-[var(--border-subtle)]',
        outline:
          'bg-transparent text-foreground border border-border hover:bg-[var(--outline-subtle)] hover:border-[var(--border-subtle)]',
        ghost:
          'bg-transparent text-muted-foreground border border-transparent hover:bg-[var(--outline-subtle)] hover:text-foreground',
        destructive:
          'bg-rose-500/15 text-rose-300 border border-rose-500/35 hover:bg-rose-500/25 hover:border-rose-500/60',
        success:
          'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25 hover:border-emerald-500/60',
        link: 'text-primary underline-offset-4 hover:underline p-0 h-auto',
      },
      size: {
        default: 'h-9 px-3.5 py-2',
        sm: 'h-8 px-2.5 text-xs rounded-md',
        lg: 'h-11 px-5 text-sm rounded-xl',
        icon: 'h-9 w-9 p-0',
        'icon-sm': 'h-8 w-8 p-0 rounded-md',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** 是否将样式透传到子元素（Radix Slot 模式） */
  asChild?: boolean
}

/**
 * 统一按钮组件，支持香槟金主按钮、次级、幽灵、危险与成功语义变体
 */
function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button'
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
