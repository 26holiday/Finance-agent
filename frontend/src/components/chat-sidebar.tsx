'use client';

import { useState, useEffect } from 'react';
import { Plus, MessageSquare, Trash2, Edit3, Check, X, Bot, Calendar, Loader2, ChevronLeft, ChevronRight, Search, MoreHorizontal } from 'lucide-react';

interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  preview?: string;
}

interface ChatSidebarProps {
  currentSessionId: string | null;
  onSessionSelect: (sessionId: string) => void;
  onNewSession: () => void;
  className?: string;
}

const Button = ({ className, variant = "default", size = "default", children, ...props }: {
  className?: string;
  variant?: "default" | "ghost" | "outline";
  size?: "default" | "sm" | "icon";
  children: React.ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) => {
  const baseStyles = "inline-flex items-center justify-center text-sm font-medium transition-all duration-200 focus:outline-none disabled:pointer-events-none disabled:opacity-50 active:scale-95 border";
  const variants = {
    default: "bg-black text-white hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200 border-black dark:border-white",
    ghost: "hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 hover:text-black dark:hover:text-white border-transparent",
    outline: "border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900 text-gray-900 dark:text-gray-100"
  };
  const sizes = {
    default: "h-10 px-4 rounded-md",
    sm: "h-8 px-3 rounded-md text-xs",
    icon: "h-10 w-10 rounded-md"
  };
    
  return (
    <button 
      className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

const Input = ({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { className?: string }) => (
  <input 
    className={`flex h-9 w-full bg-transparent border border-gray-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm transition-all duration-200 placeholder:text-gray-400 focus:border-black dark:focus:border-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    {...props}
  />
);

const ChatSidebar = ({ currentSessionId, onSessionSelect, onNewSession, className }: ChatSidebarProps) => {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [isClient, setIsClient] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [useOfflineMode, setUseOfflineMode] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setIsClient(true);
  }, []);

  const fetchSessions = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // Try to fetch from API first
      const response = await fetch('http://localhost:8001/sessions', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      
      if (response.ok) {
        const sessions = await response.json();
        const transformedSessions = sessions.map((session: any) => ({
          id: session.session_id,
          title: session.title || `Session ${session.session_id.slice(-8)}`,
          created_at: session.created_at,
          updated_at: session.last_activity,
          message_count: session.message_count,
          preview: `${session.message_count} messages, ${session.total_tool_calls} tools used`
        }));
        setSessions(transformedSessions);
        setUseOfflineMode(false);
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      console.warn('API not available, using offline mode:', error);
      setError('Backend not available - using offline mode');
      setUseOfflineMode(true);
      // Use mock data when API is not available
      setSessions(mockSessions);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  // Mock data for when API is not available
  const mockSessions: ChatSession[] = [
    {
      id: 'session_1',
      title: 'Market Analysis Q4 2024',
      created_at: new Date(Date.now() - 86400000).toISOString(),
      updated_at: new Date(Date.now() - 3600000).toISOString(),
      message_count: 12,
      preview: '12 messages, 3 tools used'
    },
    {
      id: 'session_2',
      title: 'Tech Stock Performance',
      created_at: new Date(Date.now() - 172800000).toISOString(),
      updated_at: new Date(Date.now() - 7200000).toISOString(),
      message_count: 8,
      preview: '8 messages, 2 tools used'
    },
    {
      id: 'session_3',
      title: 'Portfolio Optimization',
      created_at: new Date(Date.now() - 259200000).toISOString(),
      updated_at: new Date(Date.now() - 10800000).toISOString(),
      message_count: 15,
      preview: '15 messages, 5 tools used'
    }
  ];

  const generateSessionId = () => {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  };

  const handleNewSession = async () => {
    try {
      setCreatingSession(true);
      
      if (useOfflineMode) {
        // Create session locally
        const newSession: ChatSession = {
          id: generateSessionId(),
          title: 'New Chat',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          message_count: 0,
          preview: ''
        };
        
        setSessions(prev => [newSession, ...prev]);
        onNewSession();
        onSessionSelect(newSession.id);
        return;
      }

      // Try API first
      const response = await fetch('http://localhost:8001/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          user_id: 'web_user',
          title: 'New Chat'
        }),
      });
      
      if (response.ok) {
        const data = await response.json();
        const newSession: ChatSession = {
          id: data.session_id,
          title: data.title || 'New Chat',
          created_at: data.created_at || new Date().toISOString(),
          updated_at: data.updated_at || new Date().toISOString(),
          message_count: 0,
          preview: ''
        };
        
        setSessions(prev => [newSession, ...prev]);
        onNewSession();
        onSessionSelect(newSession.id);
      } else {
        throw new Error('Failed to create session');
      }
    } catch (error) {
      console.warn('Failed to create session via API, creating locally:', error);
      // Fallback to local creation
      const newSession: ChatSession = {
        id: generateSessionId(),
        title: 'New Chat',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        message_count: 0,
        preview: ''
      };
      
      setSessions(prev => [newSession, ...prev]);
      onNewSession();
      onSessionSelect(newSession.id);
    } finally {
      setCreatingSession(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!confirm('Are you sure you want to delete this chat session?')) return;
    
    try {
      if (!useOfflineMode) {
        const response = await fetch(`http://localhost:8001/sessions/${sessionId}`, {
          method: 'DELETE',
        });
        
        if (!response.ok && response.status !== 204) {
          throw new Error('Failed to delete session');
        }
      }
      
      // Remove from local state regardless of API success
      setSessions(prev => prev.filter(session => session.id !== sessionId));
      
      if (currentSessionId === sessionId) {
        onNewSession();
      }
    } catch (error) {
      console.warn('Failed to delete session via API, removing locally:', error);
      // Remove locally even if API fails
      setSessions(prev => prev.filter(session => session.id !== sessionId));
      
      if (currentSessionId === sessionId) {
        onNewSession();
      }
    }
  };

  const handleUpdateTitle = async (sessionId: string, newTitle: string) => {
    if (!newTitle.trim()) return;
    
    // Update locally first for immediate feedback
    setSessions(prev => prev.map(session =>
      session.id === sessionId
        ? { ...session, title: newTitle.trim() }
        : session
    ));
    
    setEditingSessionId(null);
    setEditTitle('');
    
    // Try to update via API if available
    if (!useOfflineMode) {
      try {
        await fetch(`http://localhost:8001/sessions/${sessionId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: newTitle.trim()
          }),
        });
      } catch (error) {
        console.warn('Failed to update session title via API:', error);
      }
    }
  };

  const startEditing = (session: ChatSession) => {
    setEditingSessionId(session.id);
    setEditTitle(session.title);
  };

  const cancelEditing = () => {
    setEditingSessionId(null);
    setEditTitle('');
  };

  const formatDate = (dateString: string) => {
    if (!isClient) return 'Loading...';
        
    try {
      const date = new Date(dateString);
      const now = new Date();
      const diffTime = Math.abs(now.getTime() - date.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays === 1) return 'Today';
      if (diffDays === 2) return 'Yesterday';
      if (diffDays <= 7) return `${diffDays}d ago`;
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch (error) {
      return 'Unknown';
    }
  };

  const retryConnection = () => {
    setUseOfflineMode(false);
    fetchSessions();
  };

  const filteredSessions = sessions.filter(session =>
    session.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (session.preview && session.preview.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className={`${isCollapsed ? 'w-16' : 'w-80'} bg-white dark:bg-black border-r border-gray-200 dark:border-gray-800 flex flex-col h-full transition-all duration-300 ${className}`}>
      {/* Header */}
      <div className="p-4 border-b border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between">
          {!isCollapsed && (
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-black dark:bg-white flex items-center justify-center">
                <Bot className="h-3 w-3 text-white dark:text-black" />
              </div>
              <span className="text-sm font-medium text-black dark:text-white">Finance Agent</span>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="flex-shrink-0"
          >
            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>
        
        {!isCollapsed && (
          <>
            <Button
              onClick={handleNewSession}
              disabled={creatingSession}
              className="w-full mt-4"
            >
              {creatingSession ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Plus className="h-4 w-4 mr-2" />
              )}
              {!creatingSession && 'New Chat'}
            </Button>
            
            {/* Search */}
            <div className="mt-4 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            
            {/* Error/Offline indicator */}
            {error && (
              <div className="mt-3 p-2 bg-gray-50 dark:bg-gray-900 rounded-md border border-gray-200 dark:border-gray-800">
                <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400">
                  <span>Offline mode</span>
                  <button
                    onClick={retryConnection}
                    className="text-black dark:text-white hover:underline"
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Sessions List */}
      <div className="flex-1 overflow-y-auto">
        {isCollapsed ? (
          // Collapsed view - just show new chat button
          <div className="p-2">
            <Button
              onClick={handleNewSession}
              disabled={creatingSession}
              variant="ghost"
              size="icon"
              className="w-full"
              title="New Chat"
            >
              {creatingSession ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
            </Button>
          </div>
        ) : (
          <>
            {loading ? (
              <div className="p-6 text-center">
                <div className="flex flex-col items-center gap-3 animate-fade-in">
                  <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
                  <p className="text-sm text-gray-500 dark:text-gray-400">Loading sessions...</p>
                </div>
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="p-6 text-center animate-fade-in">
                <div className="w-12 h-12 rounded-full bg-gray-50 dark:bg-gray-900 flex items-center justify-center mx-auto mb-4 border border-gray-200 dark:border-gray-800">
                  <MessageSquare className="h-6 w-6 text-gray-400" />
                </div>
                <h3 className="text-sm font-medium text-black dark:text-white mb-1">
                  {searchQuery ? 'No matching conversations' : 'No conversations yet'}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {searchQuery ? 'Try a different search term' : 'Start a new chat to begin'}
                </p>
              </div>
            ) : (
              <div className="p-3 space-y-1">
                {filteredSessions.map((session, index) => (
                  <div
                    key={session.id}
                    className={`group relative rounded-lg cursor-pointer transition-all duration-200 animate-slide-up border ${
                      currentSessionId === session.id
                        ? 'bg-black dark:bg-white text-white dark:text-black border-black dark:border-white'
                        : 'hover:bg-gray-50 dark:hover:bg-gray-900 text-black dark:text-white border-transparent hover:border-gray-200 dark:hover:border-gray-800'
                    }`}
                    style={{ animationDelay: `${index * 50}ms` }}
                    onClick={() => onSessionSelect(session.id)}
                  >
                    {editingSessionId === session.id ? (
                      <div className="p-3">
                        <div className="flex items-center gap-2">
                          <Input
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyPress={(e) => {
                              if (e.key === 'Enter') {
                                handleUpdateTitle(session.id, editTitle);
                              } else if (e.key === 'Escape') {
                                cancelEditing();
                              }
                            }}
                            className="flex-1 h-8 text-sm"
                            autoFocus
                          />
                          <Button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUpdateTitle(session.id, editTitle);
                            }}
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                          >
                            <Check className="h-3 w-3" />
                          </Button>
                          <Button
                            onClick={(e) => {
                              e.stopPropagation();
                              cancelEditing();
                            }}
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3">
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <Bot className={`h-3 w-3 flex-shrink-0 ${
                                currentSessionId === session.id 
                                  ? 'text-white dark:text-black' 
                                  : 'text-gray-500 dark:text-gray-400'
                              }`} />
                              <h3 className="text-sm font-medium truncate">
                                {session.title}
                              </h3>
                            </div>
                            {session.preview && (
                              <p className={`text-xs mb-2 line-clamp-1 ${
                                currentSessionId === session.id 
                                  ? 'text-gray-300 dark:text-gray-600' 
                                  : 'text-gray-600 dark:text-gray-400'
                              }`}>
                                {session.preview}
                              </p>
                            )}
                            <div className={`flex items-center gap-2 text-xs ${
                              currentSessionId === session.id 
                                ? 'text-gray-400 dark:text-gray-600' 
                                : 'text-gray-500 dark:text-gray-500'
                            }`}>
                              <Calendar className="h-3 w-3" />
                              <span>{formatDate(session.updated_at)}</span>
                              <span>•</span>
                              <span>{session.message_count} msgs</span>
                            </div>
                          </div>
                                                
                          <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                            <Button
                              onClick={(e) => {
                                e.stopPropagation();
                              }}
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                            >
                              <MoreHorizontal className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                        
                        {/* Action buttons on hover */}
                        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                          <Button
                            onClick={(e) => {
                              e.stopPropagation();
                              startEditing(session);
                            }}
                            variant="ghost"
                            size="icon"
                            className={`h-6 w-6 ${
                              currentSessionId === session.id
                                ? 'text-gray-400 dark:text-gray-600 hover:text-white dark:hover:text-black hover:bg-gray-800 dark:hover:bg-gray-200'
                                : 'text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white hover:bg-gray-200 dark:hover:bg-gray-700'
                            }`}
                            title="Rename"
                          >
                            <Edit3 className="h-3 w-3" />
                          </Button>
                          <Button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSession(session.id);
                            }}
                            variant="ghost"
                            size="icon"
                            className={`h-6 w-6 ${
                              currentSessionId === session.id
                                ? 'text-gray-400 dark:text-gray-600 hover:text-white dark:hover:text-black hover:bg-gray-800 dark:hover:bg-gray-200'
                                : 'text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white hover:bg-gray-200 dark:hover:bg-gray-700'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      {!isCollapsed && (
        <div className="p-4 border-t border-gray-200 dark:border-gray-800">
          <div className="text-center">
            <p className="text-xs font-medium text-black dark:text-white mb-1">Finance Agent</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {filteredSessions.length} session{filteredSessions.length !== 1 ? 's' : ''}
              {useOfflineMode && ' (offline)'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatSidebar;
