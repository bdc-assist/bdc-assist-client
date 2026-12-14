import { askedText, KG_CSS, type KgNode } from '@/kg'

import { sharedHalo } from './shared'

// a node's name; a seed's (what was asked about) is highlighted and bold, as in the legend.
// After it, muted, the words that found a concept when they aren't its name ("(≈ asthma inhaler)")
export function NodeLabel({ node, className = '' }: { node: KgNode; className?: string }) {
  const words = node.asked && (
    <span className="text-muted-foreground min-w-0 truncate font-normal">{askedText(node.asked)}</span>
  )
  if (!node.seed)
    return (
      <>
        <span className={className}>{node.label}</span>
        {words}
      </>
    )
  // bold replaces any other weight, rather than competing with it
  const rest = className.replace(/\bfont-(medium|semibold|normal)\b/, '')
  return (
    <>
      <span className={`${rest} text-foreground rounded-sm px-1 font-bold`} style={{ background: KG_CSS.halo }}>
        {node.label}
      </span>
      {words}
    </>
  )
}

// a concept's swatch in the list: a dot
export function ConceptMark({ shared }: { shared: boolean }) {
  return (
    <span className="size-2 shrink-0 self-center rounded-full" style={{ background: KG_CSS.concept, ...sharedHalo(shared) }} />
  )
}
