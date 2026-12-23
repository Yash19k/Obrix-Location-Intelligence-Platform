import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/** A window over the page: Escape closes it, the page behind does not scroll, focus moves in and back. */
export default function Modal({ label, onClose, className = 'max-w-3xl', children }) {
  const panel = useRef(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const before = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') close.current?.()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      before?.focus?.()
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-[7000] flex items-center justify-center bg-[#08111F]/60 backdrop-blur-sm p-3 sm:p-6 font-sans"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`w-full ${className} max-h-[94vh] bg-white border border-[#DDE3EC] rounded-2xl shadow-2xl overflow-hidden flex flex-col text-[#08111F] focus:outline-none`}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
