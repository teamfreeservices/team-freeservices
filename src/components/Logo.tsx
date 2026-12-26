import { cx } from '../lib/cx'
import { brand } from '../content'

export function LogoMark({ className }: { className?: string }) {
  return <img src="/onedeck-logo.png" alt="" aria-hidden className={cx('size-8 shrink-0 select-none', className)} />
}

export function Logo({ className, label }: { className?: string; label?: string }) {
  return (
    <a href="#" className={cx('inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-fg', className)}>
      <LogoMark />
      <span className="truncate">{label ?? brand.name}</span>
    </a>
  )
}
