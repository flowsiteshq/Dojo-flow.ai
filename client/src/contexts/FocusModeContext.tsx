import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react'

interface FocusModeContextType {
  isFocusMode: boolean
  isFullscreen: boolean
  isAnimating: boolean
  showOverlay: boolean
  isEntering: boolean
  showEscHint: boolean
  fullscreenNotice: string | null
  toggleFocusMode: () => void
  setFocusMode: (value: boolean) => void
  enterFullscreen: () => Promise<void>
  exitFullscreen: () => Promise<void>
  toggleFullscreen: () => Promise<void>
}

const FocusModeContext = createContext<FocusModeContextType | undefined>(undefined)
type FullscreenDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void }
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
const nativeElement = () => document.fullscreenElement || (document as FullscreenDocument).webkitFullscreenElement || null
const storeFocus = (value: boolean) => {
  try { localStorage.setItem('dojoFlowFocusMode', value ? 'on' : 'off') } catch { /* optional preference storage */ }
}

export function FocusModeProvider({ children }: { children: ReactNode }) {
  // Fullscreen requires a new trusted user gesture after a reload. Do not
  // restore a chrome-visible, half-active focus state from local storage.
  const [isFocusMode, setIsFocusMode] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(() => typeof document !== 'undefined' && !!nativeElement())
  const [isAnimating, setIsAnimating] = useState(false)
  const [showOverlay, setShowOverlay] = useState(false)
  const [isEntering, setIsEntering] = useState(false)
  const [showEscHint, setShowEscHint] = useState(false)
  const [fullscreenNotice, setFullscreenNotice] = useState<string | null>(null)
  const focusRef = useRef(false)
  const nativeWasActive = useRef(false)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const intent = useRef(0)

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }, [])

  const resetFocus = useCallback(() => {
    intent.current++
    focusRef.current = false
    clearTimers()
    setIsFocusMode(false)
    storeFocus(false)
    setIsEntering(false)
    setShowOverlay(false)
    setShowEscHint(false)
    setIsAnimating(false)
    setFullscreenNotice(null)
  }, [clearTimers])

  const enterFullscreen = useCallback(async () => {
    setFullscreenNotice(null)
    if (nativeElement()) {
      nativeWasActive.current = true
      setIsFullscreen(true)
      return
    }
    const root = document.documentElement as FullscreenElement
    const request = root.requestFullscreen || root.webkitRequestFullscreen
    if (!request) {
      setFullscreenNotice('This browser does not provide app fullscreen. Use the browser’s fullscreen command if available.')
      return
    }
    try {
      // Called directly from a click/keypress, before any animation timer or await.
      await request.call(root)
      const active = !!nativeElement()
      nativeWasActive.current = active
      setIsFullscreen(active)
      if (!active) setFullscreenNotice('Browser fullscreen is unavailable. The workspace is still using the full window.')
    } catch {
      setIsFullscreen(!!nativeElement())
      setFullscreenNotice('Browser fullscreen was not allowed. Use F11 or the browser’s fullscreen menu if available.')
    }
  }, [])

  const exitFullscreen = useCallback(async () => {
    try {
      if (nativeElement()) {
        const doc = document as FullscreenDocument
        const exit = doc.exitFullscreen || doc.webkitExitFullscreen
        if (exit) await exit.call(doc)
      }
    } catch { /* browser may already have exited */ }
    setIsFullscreen(!!nativeElement())
  }, [])

  const toggleFullscreen = useCallback(async () => {
    if (nativeElement()) {
      await exitFullscreen()
    } else {
      await enterFullscreen()
    }
  }, [enterFullscreen, exitFullscreen])

  const setFocusMode = useCallback((value: boolean) => {
    if (value === focusRef.current) return
    if (!value) {
      resetFocus()
      void exitFullscreen()
      return
    }
    clearTimers()
    const token = ++intent.current
    focusRef.current = true
    setIsFocusMode(true)
    storeFocus(true)
    setShowEscHint(false)
    setIsEntering(true)
    setShowOverlay(true)
    setIsAnimating(true)

    // Native fullscreen must be requested within the original user gesture.
    void enterFullscreen().then(() => {
      if (token !== intent.current && !focusRef.current && nativeElement()) {
        void exitFullscreen()
      }
    })
    timers.current = [
      setTimeout(() => { setShowOverlay(false); setIsEntering(false) }, 850),
      setTimeout(() => { setShowEscHint(true); setIsAnimating(false) }, 950),
    ]
  }, [clearTimers, enterFullscreen, exitFullscreen, resetFocus])

  const toggleFocusMode = useCallback(() => setFocusMode(!focusRef.current), [setFocusMode])

  useEffect(() => {
    storeFocus(false)
    const handleFullscreenChange = () => {
      const active = !!nativeElement()
      const wasActive = nativeWasActive.current
      nativeWasActive.current = active
      setIsFullscreen(active)
      if (active) setFullscreenNotice(null)
      // Escape / browser UI may exit native fullscreen without a keydown event.
      if (!active && wasActive && focusRef.current) resetFocus()
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
      clearTimers()
    }
  }, [resetFocus, clearTimers])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusRef.current) {
        e.preventDefault()
        setFocusMode(false)
      } else if (e.key.toLowerCase() === 'f' && focusRef.current && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = document.activeElement as HTMLElement | null
        if (target?.matches('input, textarea, select, [contenteditable="true"]') || target?.isContentEditable) return
        e.preventDefault()
        void toggleFullscreen()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [setFocusMode, toggleFullscreen])

  return (
    <FocusModeContext.Provider value={{
      isFocusMode, isFullscreen, isAnimating, showOverlay, isEntering, showEscHint, fullscreenNotice,
      toggleFocusMode, setFocusMode, enterFullscreen, exitFullscreen, toggleFullscreen
    }}>
      {children}
    </FocusModeContext.Provider>
  )
}

export function useFocusMode() {
  const context = useContext(FocusModeContext)
  if (context === undefined) throw new Error('useFocusMode must be used within a FocusModeProvider')
  return context
}
