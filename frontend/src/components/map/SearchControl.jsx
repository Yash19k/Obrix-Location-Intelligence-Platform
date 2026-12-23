/**
 * Place search. Our own API asks the geocoders, so the browser needs no access to
 * them. A new search cancels the previous one: an old answer never replaces a newer.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search, X, Loader2, MapPin } from 'lucide-react'
import useMapStore from '@/store/mapStore'
import geocodeService from '@/services/geocodeService'
import { apiError } from '@/lib/apiError'

const COORDINATES = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/

export default function SearchControl() {
  const { selectCoordinates, setMapCenter } = useMapStore()
  const [query, setQuery] = useState('')
  const [state, setState] = useState({ status: 'idle', results: [], note: '' })
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [box, setBox] = useState(null)
  const wrap = useRef(null)
  const picked = useRef('')

  const place = useCallback(() => {
    const rect = wrap.current?.getBoundingClientRect()
    if (rect) setBox({ top: rect.bottom + 6, left: rect.left, width: rect.width })
  }, [])

  useEffect(() => {
    const text = query.trim()
    if (text === picked.current) return undefined
    const match = text.match(COORDINATES)
    if (match && Math.abs(match[1]) <= 90 && Math.abs(match[2]) <= 180) {
      setState({ status: 'done', note: '', results: [{ name: text, detail: 'Go to these coordinates', lat: Number(match[1]), lon: Number(match[2]) }] })
      setOpen(true)
      place()
      return undefined
    }
    if (text.length < 3) {
      setState({ status: 'idle', results: [], note: '' })
      setOpen(false)
      return undefined
    }

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((s) => ({ ...s, status: 'loading' }))
      try {
        const { data } = await geocodeService.search(text, useMapStore.getState().mapCenter, controller.signal)
        setState({
          status: 'done',
          results: data.results,
          note: data.results.length
            ? (data.complete ? '' : 'Online search is unavailable. These are stored places only.')
            : (data.complete ? `Nothing found for “${text}”` : 'Online search is unavailable. Try again, or click on the map.'),
        })
        setActive(0)
        setOpen(true)
        place()
      } catch (err) {
        if (controller.signal.aborted) return
        setState({ status: 'done', results: [], note: apiError(err, 'The search failed. Please try again.') })
        setOpen(true)
        place()
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, place])

  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => {
      if (!wrap.current?.contains(e.target) && !document.getElementById('obrix-search-results')?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', outside)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('mousedown', outside)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  const choose = (item) => {
    picked.current = item.name
    setQuery(item.name)
    setOpen(false)
    setState({ status: 'idle', results: [], note: '' })
    selectCoordinates(Number(Number(item.lat).toFixed(6)), Number(Number(item.lon).toFixed(6)))
    setMapCenter([Number(item.lat), Number(item.lon)], 15)
  }

  const onKeyDown = (e) => {
    if (!open || !state.results.length) return
    const last = state.results.length - 1
    if (e.key === 'ArrowDown') setActive((i) => Math.min(last, i + 1))
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1))
    else if (e.key === 'Enter') choose(state.results[active])
    else if (e.key === 'Escape') setOpen(false)
    else return
    e.preventDefault()
  }

  return (
    <div ref={wrap} className="relative w-full font-sans">
      <div className="relative flex items-center">
        <div className="absolute left-3.5 pointer-events-none z-10">
          {state.status === 'loading'
            ? <Loader2 className="w-4 h-4 animate-spin text-[#315CF5]" />
            : <Search className="w-4 h-4 text-[#5D6675]" />}
        </div>
        <input
          id="map-search-input"
          type="text"
          role="combobox"
          aria-label="Search for a place"
          aria-expanded={open}
          aria-controls="obrix-search-results"
          value={query}
          onChange={(e) => { picked.current = ''; setQuery(e.target.value) }}
          onKeyDown={onKeyDown}
          onFocus={() => { if (state.results.length) { setOpen(true); place() } }}
          placeholder="Area, landmark or coordinates"
          autoComplete="off"
          className="w-full bg-white border border-[#DDE3EC] rounded-xl pl-10 pr-9 py-2.5 text-xs text-[#08111F] placeholder-[#8A94A3] font-medium shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#315CF5]/20 focus:border-[#315CF5] transition-all duration-150 hover:border-[#315CF5]/35"
        />
        {query && (
          <button aria-label="Clear search" onClick={() => { picked.current = ''; setQuery('') }} className="absolute right-3 text-[#8A94A3] hover:text-[#08111F] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && box && createPortal(
        <div
          id="obrix-search-results"
          role="listbox"
          style={{ position: 'fixed', ...box, zIndex: 6000 }}
          className="bg-white border border-[#DDE3EC] rounded-2xl shadow-xl overflow-hidden font-sans"
        >
          {state.results.map((item, i) => (
            <button
              key={`${item.lat},${item.lon},${item.name}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(item)}
              className={`w-full flex items-start gap-3 px-4 py-2.5 border-b border-[#E8ECF2] last:border-0 text-left cursor-pointer ${i === active ? 'bg-[#F3F6FF]' : ''}`}
            >
              <MapPin className="w-4 h-4 text-[#315CF5] mt-0.5 shrink-0" />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-[#08111F] truncate">{item.name}</span>
                {item.detail && <span className="block text-[11px] text-[#5D6675] truncate font-medium">{item.detail}</span>}
              </span>
            </button>
          ))}
          {state.note && <p className="px-4 py-3 text-xs text-[#5D6675] font-medium">{state.note}</p>}
        </div>,
        document.body,
      )}
    </div>
  )
}
