export default function PageHeader({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-[#DDE3EC] rounded-2xl p-6 shadow-2xs">
      <div className="space-y-1.5">
        <h1 className="flex items-center gap-2.5 text-2xl font-extrabold text-[#08111F]">
          <span className="w-10 h-10 rounded-xl bg-[#E9EFFF] border border-[#315CF5]/20 text-[#315CF5] flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </span>
          {title}
        </h1>
        <p className="text-xs text-[#5D6675] leading-relaxed">{text}</p>
      </div>
      {action}
    </div>
  )
}
