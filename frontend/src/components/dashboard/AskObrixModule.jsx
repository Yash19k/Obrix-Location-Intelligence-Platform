import { useNavigate } from 'react-router-dom'
import { Sparkles, ArrowRight } from 'lucide-react'
import useAiChatStore from '@/store/aiChatStore'
import { scoreOf } from '@/lib/analysis'
import { businessLabel } from '@/lib/format'

export default function AskObrixModule({ requests }) {
  const navigate = useNavigate()
  const scored = requests.filter((r) => scoreOf(r) !== null)
  // Only comparable when the business type and the radius are the same.
  const rival = scored.slice(1).find((r) => r.business_type === scored[0].business_type && r.radius_m === scored[0].radius_m)

  const prompts = [
    scored[0] && { text: 'Why did my latest location get this score?', context: ['single_analysis', scored[0]] },
    rival && { text: `Which of my two latest ${businessLabel(scored[0].business_type).toLowerCase()} places is better?`, context: ['comparison', { primaryResult: scored[0], secondaryResult: rival }] },
    { text: 'What makes a good cafe location?' },
    { text: 'How should I compare two sites?' },
  ].filter(Boolean).slice(0, 3)

  const ask = ({ text, context }) => {
    const chat = useAiChatStore.getState()
    if (context) chat.openChat(...context)
    else chat.createNewChat()
    chat.sendMessage(text)
    navigate('/ask-obrix')
  }

  return (
    <div className="bg-white border border-[#DDE3EC] rounded-2xl p-5 sm:p-6 text-[#08111F] shadow-xs font-sans relative overflow-hidden">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#E9EFFF] border border-[#315CF5]/20 flex items-center justify-center text-[#315CF5] shrink-0 shadow-2xs">
            <Sparkles className="w-4 h-4 text-[#315CF5]" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#08111F] font-sans leading-tight">
              Ask Obrix
            </h3>
          </div>
        </div>
      </div>

      <p className="text-xs text-[#5D6675] leading-relaxed mb-4 font-sans font-normal">
        Ask about your scores, competition, access, or how to choose a place.
      </p>

      {/* Suggested Prompt Chips */}
      <div className="space-y-2 mb-5">
        <div className="flex flex-wrap gap-2">
          {prompts.map((prompt) => (
            <button
              key={prompt.text}
              onClick={() => ask(prompt)}
              className="text-xs font-sans font-bold text-[#5D6675] bg-[#F8FAFC] hover:bg-[#E9EFFF] border border-[#DDE3EC] hover:border-[#315CF5]/30 hover:text-[#315CF5] px-3 py-1.5 rounded-full transition-all duration-150 text-left cursor-pointer shadow-2xs"
            >
              {prompt.text}
            </button>
          ))}
        </div>
      </div>

      {/* CTA Button */}
      <button
        onClick={() => navigate('/ask-obrix')}
        id="dashboard-ask-obrix-cta"
        className="w-full inline-flex items-center justify-center gap-2 bg-[#315CF5] hover:bg-[#2448D8] text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all shadow-md cursor-pointer"
      >
        <span>Open Ask Obrix</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
