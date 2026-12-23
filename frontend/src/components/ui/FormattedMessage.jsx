/** The small part of Markdown that the assistant uses. Text only, never HTML. */

function Inline({ text }) {
  return text.split(/(\*\*[^*]+\*\*|\*[^\s*](?:[^*\n]*[^\s*])?\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i} className="font-extrabold">{part.slice(2, -2)}</strong>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={i} className="font-mono">{part.slice(1, -1)}</code>
    return part
  })
}

const BULLET = /^\s*[-*•]\s+/
const NUMBER = /^\s*\d+[.)]\s+/
const HEADING = /^\s*#{1,6}\s+/
const TABLE = /^\s*\|.*\|\s*$/

function kindOf(line) {
  if (!line.trim()) return 'gap'
  if (TABLE.test(line)) return 'table'
  if (HEADING.test(line)) return 'heading'
  if (BULLET.test(line)) return 'bullets'
  if (NUMBER.test(line)) return 'numbers'
  return 'text'
}

function blocksOf(content) {
  const blocks = []
  let previous = 'gap'
  for (const line of content.split('\n')) {
    const kind = kindOf(line)
    const last = blocks[blocks.length - 1]
    // A blank line between two list items does not start the numbering again.
    const joins = last?.kind === kind && kind !== 'heading' && (previous !== 'gap' || kind !== 'text')
    if (kind !== 'gap') {
      if (joins) last.lines.push(line)
      else blocks.push({ kind, lines: [line] })
    }
    previous = kind
  }
  return blocks
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

function Block({ kind, lines }) {
  if (kind === 'heading') return <h4 className="text-sm font-extrabold"><Inline text={lines[0].replace(HEADING, '')} /></h4>
  if (kind === 'bullets') {
    return <ul className="space-y-1.5 pl-4 list-disc marker:text-[#315CF5]">{lines.map((l, i) => <li key={i}><Inline text={l.replace(BULLET, '')} /></li>)}</ul>
  }
  if (kind === 'numbers') {
    return <ol start={parseInt(lines[0], 10)} className="space-y-1.5 pl-5 list-decimal marker:font-bold marker:text-[#315CF5]">{lines.map((l, i) => <li key={i}><Inline text={l.replace(NUMBER, '')} /></li>)}</ol>
  }
  if (kind === 'table') {
    const [head, ...body] = lines.map(cells).filter((row) => !row.every((c) => /^:?-+:?$/.test(c)))
    return (
      <div className="overflow-x-auto">
        <table className="text-left border border-[#DDE3EC]">
          <thead className="bg-[#F6F8FC]"><tr>{head.map((c, i) => <th key={i} className="px-3 py-1.5 border-b border-[#DDE3EC]"><Inline text={c} /></th>)}</tr></thead>
          <tbody>{body.map((row, r) => <tr key={r}>{row.map((c, i) => <td key={i} className="px-3 py-1.5 border-b border-[#DDE3EC]"><Inline text={c} /></td>)}</tr>)}</tbody>
        </table>
      </div>
    )
  }
  return <p className="whitespace-pre-line"><Inline text={lines.join('\n')} /></p>
}

export default function FormattedMessage({ content }) {
  if (!content) return null
  return (
    <div className="space-y-3 text-xs leading-relaxed text-[#08111F]">
      {blocksOf(content).map((block, i) => <Block key={i} {...block} />)}
    </div>
  )
}
