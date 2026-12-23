/** Nothing of one account may stay on screen for the next one. */

import useAuthStore from './authStore'
import useAiChatStore from './aiChatStore'
import useAnalysisStore from './analysisStore'
import useLocationStore from './locationStore'
import useMapStore from './mapStore'
import useReportStore from './reportStore'

let owner = useAuthStore.getState().user?.id

useAuthStore.subscribe(({ user }) => {
  if (user?.id === owner) return
  owner = user?.id
  useMapStore.getState().reset()
  useAiChatStore.getState().createNewChat()
  useAiChatStore.setState({ conversations: [] })
  useAnalysisStore.setState({ requests: [], total: 0, error: null })
  useLocationStore.setState({ savedLocations: [], error: null })
  useReportStore.setState({ reports: [], activeReport: null, error: null })
})
