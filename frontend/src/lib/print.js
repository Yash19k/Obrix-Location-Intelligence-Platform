/**
 * Print / "Save as PDF" documents. All text is escaped: report text comes from a
 * language model and from map data, so it must never be treated as HTML.
 */

import { businessLabel, formatCoords, formatDate, toNumber } from './format'

export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const STYLE = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { margin: 16mm; }
  body { font: 13px/1.6 Manrope, system-ui, sans-serif; color: #08111f; margin: 0; }
  header { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #315cf5; padding-bottom: 14px; margin-bottom: 20px; }
  h1 { font-size: 21px; margin: 0; }
  h2 { font-size: 13px; color: #315cf5; margin: 0 0 6px; }
  h3 { font-size: 12px; margin: 0 0 4px; }
  p { margin: 0 0 6px; }
  ul { margin: 0; padding-left: 18px; }
  .sub { color: #5d6675; margin-top: 4px; }
  .brand { color: #315cf5; font-weight: 700; white-space: nowrap; }
  .box { border: 1px solid #dde3ec; border-radius: 10px; padding: 14px 16px; margin-bottom: 12px; break-inside: avoid; }
  .lead { background: #f3f6ff; border-color: #c9d6fd; }
  .grade { font-size: 18px; font-weight: 700; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #dde3ec; }
  .win { font-weight: 700; background: #e7f7e9; }
  footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #dde3ec; font-size: 11px; color: #5d6675; }
`

const SOURCE = 'Based on OpenStreetMap data, © OpenStreetMap contributors. Rent, footfall and income are not measured. Visit the site before you decide.'

/** Opens the print dialog. Resolves when it was opened, rejects if the browser refuses. */
export function printDocument(title, body) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
    // The file name that the browser suggests comes from the top page's title.
    const pageTitle = document.title
    frame.onload = () => {
      try {
        const win = frame.contentWindow
        const done = () => {
          document.title = pageTitle
          setTimeout(() => frame.remove(), 500)
        }
        win.addEventListener('afterprint', done, { once: true })
        document.title = title
        win.focus()
        win.print()
        window.focus() // otherwise Escape keeps going to the hidden frame
        resolve()
        // Some browsers never send afterprint.
        setTimeout(done, 60_000)
      } catch (err) {
        document.title = pageTitle
        frame.remove()
        reject(err)
      }
    }
    frame.srcdoc = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`
    document.body.appendChild(frame)
  })
}

const list = (items) => (items?.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '')
const section = (title, html) => (html ? `<div class="box"><h2>${esc(title)}</h2>${html}</div>` : '')
const text = (value) => (value ? `<p>${esc(value)}</p>` : '')
const labelled = (label, value) => (value ? `<p><strong>${esc(label)}:</strong> ${esc(value)}</p>` : '')

export function printReport(report) {
  const ai = report.ai_report_json || {}
  const swot = ai.swot || {}
  const risks = ai.risk_assessment || {}
  const rec = ai.investment_recommendation || {}
  const plan = ai.business_strategy || {}
  const score = toNumber(report.score)
  const quarter = (label, items) => (items?.length ? `<div><h3>${label}</h3>${list(items)}</div>` : '')

  return printDocument(report.title || 'Obrix location report', `
    <header>
      <div><h1>${esc(report.title || 'Location report')}</h1>
        <div class="sub">${esc(businessLabel(report.business_type))} · ${esc(formatCoords(report.latitude, report.longitude))} · ${esc(formatDate(report.created_at))}</div></div>
      <div class="brand">Obrix</div>
    </header>
    <div class="box lead"><div class="grade">Grade ${esc(rec.grade || 'not given')}${score === null ? '' : ` · ${score.toFixed(1)}/100`}</div>${text(rec.reasoning)}</div>
    ${section('Summary', text(ai.executive_summary))}
    ${section('Location', text(ai.location_overview))}
    ${section('What the score means', text(ai.readiness_interpretation))}
    ${section('Accessibility', text(ai.accessibility_analysis))}
    ${section('Competition', text(ai.competitor_analysis))}
    ${section('Surroundings', text(ai.infrastructure_analysis) + text(ai.nearby_amenities_summary))}
    ${section('Strengths, weaknesses, opportunities, threats', `<div class="grid">${quarter('Strengths', swot.strengths)}${quarter('Weaknesses', swot.weaknesses)}${quarter('Opportunities', swot.opportunities)}${quarter('Threats', swot.threats)}</div>`)}
    ${section('Risks', labelled('Business', risks.business_risks) + labelled('Accessibility', risks.accessibility_risks) + labelled('Infrastructure', risks.infrastructure_risks) + labelled('Market', risks.market_risks))}
    ${section('Action plan', labelled('Target customers', plan.target_customers) + labelled('Opening hours', plan.best_operating_hours) + list([...(plan.marketing_ideas || []), ...(plan.business_improvements || [])]))}
    ${section('Outlook', text(ai.future_potential))}
    ${section('Conclusion', text(ai.final_conclusion))}
    <footer>${esc(SOURCE)}</footer>`)
}

export function printComparison(siteA, siteB, comparison) {
  const place = (letter, site) =>
    `<div class="box"><h2>Location ${letter}</h2><strong>${esc(businessLabel(site.business_type))}</strong><div class="sub">${esc(formatCoords(site.latitude, site.longitude))}${site.radius_m ? ` · ${esc(site.radius_m)} m radius` : ''}</div></div>`
  return printDocument('Obrix location comparison', `
    <header><div><h1>Location comparison</h1><div class="sub">${esc(formatDate(new Date()))}</div></div><div class="brand">Obrix</div></header>
    <div class="box lead"><div class="grade">${esc(comparison.title)}</div>${text(comparison.summary)}</div>
    <div class="grid">${place('A', siteA)}${place('B', siteB)}</div>
    <table><thead><tr><th>Measure</th><th>Location A</th><th>Location B</th></tr></thead><tbody>
      ${comparison.rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="${r.winner === 'a' ? 'win' : ''}">${esc(r.a)}</td><td class="${r.winner === 'b' ? 'win' : ''}">${esc(r.b)}</td></tr>`).join('')}
    </tbody></table>
    <footer>${esc(SOURCE)}</footer>`)
}
