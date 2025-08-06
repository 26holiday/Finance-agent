'use client'

import * as React from 'react'

interface SidebarContext {
  isSidebarOpen: boolean
  toggleSidebar: () => void
  openSidebar: () => void
  closeSidebar: () => void
}

const SidebarContext = React.createContext<SidebarContext | undefined>(undefined)

export function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider')
  }
  return context
}

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false)

  const toggleSidebar = React.useCallback(() => {
    setIsSidebarOpen(prev => !prev)
  }, [])

  const openSidebar = React.useCallback(() => {
    setIsSidebarOpen(true)
  }, [])

  const closeSidebar = React.useCallback(() => {
    setIsSidebarOpen(false)
  }, [])

  const value = React.useMemo(
    () => ({
      isSidebarOpen,
      toggleSidebar,
      openSidebar,
      closeSidebar
    }),
    [isSidebarOpen, toggleSidebar, openSidebar, closeSidebar]
  )

  return React.createElement(
    SidebarContext.Provider,
    { value },
    children
  )
}
