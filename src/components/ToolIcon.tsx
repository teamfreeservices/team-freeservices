import { useState } from 'react'

import { cx } from '../lib/cx'
import type { Tool } from '../lib/hubData'
import { categoryIconKey, iconFor } from '../lib/icons'

// Icon priority: favicon (when mode is favicon) or the uploaded image (mode
// custom). If the image fails to load, the category default icon is used.
export function ToolIcon({ tool, className = 'size-5' }: { tool: Tool; className?: string }) {
  const mode = tool.iconMode ?? 'favicon'
  const src = mode === 'custom' ? tool.customIcon : mode === 'favicon' ? tool.favicon : undefined
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const Fallback = iconFor(categoryIconKey(tool.category))

  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt=""
        width={20}
        height={20}
        loading="lazy"
        onError={() => setFailedSrc(src)}
        className={cx('rounded-[4px] object-contain', className)}
      />
    )
  }
  return <Fallback className={className} />
}
