export default function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="py-14 rounded-2xl border border-[#DDE3EC] bg-white flex flex-col items-center text-center px-6 space-y-4 shadow-2xs">
      <div className="w-14 h-14 rounded-2xl bg-[#E9EFFF] text-[#315CF5] border border-[#315CF5]/20 flex items-center justify-center">
        <Icon className="w-6 h-6" />
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="text-base font-extrabold text-[#08111F]">{title}</h3>
        <p className="text-xs text-[#5D6675] leading-relaxed">{text}</p>
      </div>
      {action}
    </div>
  )
}
