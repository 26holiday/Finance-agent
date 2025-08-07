'use client';


import StreamingFinanceChat from '@/components/finance-chat-streaming';
import ChatSidebar from '../components/chat-sidebar'
import { useState } from 'react'
import './globals.css'
import '../styles/animations.css'
import '../styles/minimal_animations.css'


export default function Home() {
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);

  const handleSessionSelect = (sessionId: string) => {
    setCurrentSessionId(sessionId);
  };

  const handleNewSession = () => {
    setCurrentSessionId(null);
  };

  return (
    <main className="h-screen flex bg-white dark:bg-black">
      <ChatSidebar
        currentSessionId={currentSessionId}
        onSessionSelect={handleSessionSelect}
        onNewSession={handleNewSession}
      />
      <div className="flex-1 min-w-0">
        <StreamingFinanceChat sessionId={currentSessionId} />
      </div>
    </main>
  );
}