import { Fragment } from 'react'

/** Render limited emphasis and HTTP(S) links as text and React elements. */
export default function DescriptionText({ value }: { value: string }) {
  const parts = value.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g)
  return <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
    if (link) {
      try { const url = new URL(link[2]); if (!url.username && !url.password && url.hostname) return <a key={index} href={url.href} target="_blank" rel="noopener noreferrer">{link[1]}</a> } catch { /* retain text */ }
    }
    return <Fragment key={index}>{part}</Fragment>
  })}</span>
}
