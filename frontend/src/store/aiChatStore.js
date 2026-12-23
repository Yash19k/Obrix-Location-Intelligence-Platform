import { create } from 'zustand'
import aiService from '@/services/aiService'
import { apiError } from '@/lib/apiError'
import { compactAnalysis } from '@/lib/analysis'

const EMPTY = {
  activeConversationId: null,
  contextType: 'general', // 'general' | 'single_analysis' | 'comparison'
  analysisContext: null,
  messages: [],
  isLoading: false,
  error: null,
  failedMessage: null,
}

// Answers that arrive after the user moved to another chat are not shown there.
let turn = 0

const useAiChatStore = create((set, get) => ({
  ...EMPTY,
  conversations: [],
  isFetchingList: false,

  fetchConversations: async () => {
    set({ isFetchingList: true })
    try {
      const { items } = await aiService.listConversations()
      set({ conversations: items, isFetchingList: false })
    } catch {
      set({ isFetchingList: false })
    }
  },

  selectConversation: async (id) => {
    const mine = ++turn
    set({ ...EMPTY, activeConversationId: id, isLoading: true })
    try {
      const [{ data }, { items }] = await Promise.all([aiService.getConversation(id), aiService.getMessages(id)])
      if (mine !== turn) return
      const hasContext = data.analysis_context && Object.keys(data.analysis_context).length > 0
      set({
        contextType: data.context_type || 'general',
        analysisContext: hasContext ? data.analysis_context : null,
        messages: items.map(({ role, content }) => ({ role, content })),
        isLoading: false,
      })
    } catch (err) {
      if (mine === turn) set({ ...EMPTY, error: apiError(err, 'Could not load this conversation.') })
    }
  },

  createNewChat: () => {
    turn += 1
    set(EMPTY)
  },

  /** Start a chat about one analysis, or about two: { primaryResult, secondaryResult }. */
  openChat: (contextType, context) => {
    turn += 1
    set({
      ...EMPTY,
      contextType,
      analysisContext: contextType === 'comparison'
        ? { primaryResult: compactAnalysis(context.primaryResult), secondaryResult: compactAnalysis(context.secondaryResult) }
        : compactAnalysis(context),
    })
  },

  /** The pin moved, so a chat about the previous place no longer fits. */
  clearContext: () => {
    if (!get().analysisContext) return
    turn += 1
    set(EMPTY)
  },

  renameConversation: async (id, title) => {
    try {
      const { data } = await aiService.updateConversation(id, { title })
      set((state) => ({ conversations: state.conversations.map((c) => (c.id === id ? { ...c, title: data.title } : c)) }))
      return { success: true }
    } catch (err) {
      return { success: false, error: apiError(err, 'Could not rename the conversation.') }
    }
  },

  deleteConversation: async (id) => {
    try {
      await aiService.deleteConversation(id)
      set((state) => ({ conversations: state.conversations.filter((c) => c.id !== id) }))
      if (get().activeConversationId === id) get().createNewChat()
      return { success: true }
    } catch (err) {
      return { success: false, error: apiError(err, 'Could not delete the conversation.') }
    }
  },

  sendMessage: async (text) => {
    const message = text?.trim()
    const { activeConversationId, contextType, analysisContext, messages, isLoading } = get()
    if (!message || isLoading) return
    const mine = ++turn
    const asked = [...messages, { role: 'user', content: message }]
    set({ messages: asked, isLoading: true, error: null, failedMessage: null })

    try {
      const { data } = await aiService.chat({
        message,
        conversation_id: activeConversationId || undefined,
        context_type: contextType,
        analysis_context: analysisContext || undefined,
      })
      set((state) => {
        const known = state.conversations.find((c) => c.id === data.conversation_id)
        const entry = { ...known, id: data.conversation_id, title: data.title, updated_at: new Date().toISOString() }
        return { conversations: [entry, ...state.conversations.filter((c) => c.id !== entry.id)] }
      })
      if (mine !== turn) return
      set({ messages: [...asked, { role: 'assistant', content: data.answer }], activeConversationId: data.conversation_id, isLoading: false })
    } catch (err) {
      if (mine !== turn) return
      // Take the question back out, so that a retry does not show it twice.
      set({ messages, isLoading: false, failedMessage: message, error: apiError(err, 'Obrix AI is unavailable at the moment. Please try again.') })
    }
  },

  retry: () => get().sendMessage(get().failedMessage),
}))

export default useAiChatStore
