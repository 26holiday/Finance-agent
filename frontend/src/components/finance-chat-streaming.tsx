'use client';

import { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, Loader2, MessageCircle, ArrowDown, Settings } from 'lucide-react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { ToolCallDisplay, EnhancedMessageDisplay, ParallelAgentDisplay } from './tool-display';
import { 
  Message, StreamEvent, 
  LogEvent, AgentStream, 
  ToolInfoEvent, ContentDeltaEvent, 
  FinalResponseEvent, AgentCompleteEvent, 
  AgentStartEvent, ToolStartEvent, 
  ToolCompleteEvent, ErrorEvent, 
  ParallelStartEvent, SessionCreatedEvent, 
  StreamCompleteEvent
} from '../lib/types';

const Input = ({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { className?: string }) => (
  <input 
    className={`flex h-11 w-full bg-transparent border-0 border-b border-gray-200 dark:border-gray-800 px-0 py-3 text-sm transition-all duration-300 placeholder:text-gray-400 focus:border-gray-900 dark:focus:border-gray-100 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    {...props}
  />
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  className?: string;
  variant?: "default" | "ghost";
  size?: "default" | "sm" | "icon";
}

const Button = ({ className, variant = "default", size = "default", ...props }: ButtonProps) => {
  const baseStyles = "inline-flex items-center justify-center text-sm font-medium transition-all duration-200 focus:outline-none disabled:pointer-events-none disabled:opacity-50 active:scale-95";
  const variants = {
    default: "bg-gray-900 text-white hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-200",
    ghost: "hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100"
  };
  const sizes = {
    default: "h-11 px-6 rounded-lg",
    sm: "h-8 px-3 rounded-md text-xs",
    icon: "h-11 w-11 rounded-lg"
  };
    
  return (
    <button 
      className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  );
};



interface StreamingFinanceChatProps {
  sessionId?: string | null;
}

export default function StreamingFinanceChat({ sessionId }: StreamingFinanceChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(sessionId || null);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  
  // New state for tracking parallel streaming
  const [isParallelStreaming, setIsParallelStreaming] = useState(false);
  // Remove ReportAgent streaming tracking per new design
  // const [isReportStreaming, setIsReportStreaming] = useState(false);
  // UI toggles for sections
  const [showParallel, setShowParallel] = useState(true);
  const [showSteps, setShowSteps] = useState(true); // open by default
  // Collapse all sections when final output starts streaming
  const collapseSections = () => { setShowParallel(false); setShowSteps(false); };
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isLoadingRef = useRef(false);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleScroll = () => {
    if (messagesContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
      const isNearBottom = scrollHeight - scrollTop - clientHeight < 100;
      setShowScrollButton(!isNearBottom);
    }
  };

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (container) {
      container.addEventListener('scroll', handleScroll);
      return () => container.removeEventListener('scroll', handleScroll);
    }
  }, []);

  // Only auto-scroll when not loading
  useEffect(() => {
    if (!isLoading) {
      scrollToBottom();
    }
  }, [messages, isLoading]);

  useEffect(() => {
    if (sessionId && sessionId !== currentSessionId) {
      setCurrentSessionId(sessionId);
      loadSessionMessages(sessionId);
    } else if (!sessionId && currentSessionId) {
      setMessages([]);
      setCurrentSessionId(null);
      setApiError(null);
    }
  }, [sessionId]);

  const loadSessionMessages = async (sessionId: string) => {
    try {
      setApiError(null);
      const response = await fetch(`http://localhost:8001/sessions/${sessionId}/messages`);
      if (response.ok) {
        const data = await response.json();
        const loadedMessages: Message[] = data.messages.map((msg: any) => ({
          id: msg.id || `msg_${Date.now()}_${Math.random()}`,
          role: msg.role,
          content: msg.content,
          timestamp: msg.timestamp,
          completed_tools: msg.completed_tools || [],
          stream_logs: msg.stream_logs || [],
          agent_streams: msg.agent_streams || {},
          is_parallel: msg.is_parallel || false
        }));
        setMessages(loadedMessages);
      }
    } catch (error) {
      console.warn('Failed to load session messages:', error);
      setApiError('Unable to load previous messages - backend not available');
      setMessages([]);
    }
  };

  const handleSendMessage = async () => {
    const callId = Math.floor(Math.random() * 10000);
    console.log(`[${callId}] handleSendMessage called. isLoadingRef is: ${isLoadingRef.current}`);
        
    if (!input.trim() || isLoadingRef.current) return;
        
    isLoadingRef.current = true;
    setIsLoading(true);
    setApiError(null);
    setIsParallelStreaming(false);
    // setIsReportStreaming(false);
    
    const userMessage: Message = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: input.trim(),
      timestamp: new Date().toISOString()
    };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
        
    const assistantMessageId = `assistant_${Date.now()}`;
        
    setMessages(prev => [...prev, {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      stream_logs: [],
      completed_tools: [],
      agent_streams: {},
      is_parallel: false
    }]);

    const API_URL = 'http://localhost:8001/chat/stream';
    
    try {
      await fetchEventSource(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: userMessage.content,
          session_id: currentSessionId,
          user_id: 'web_user_streaming'
        }),
                
        onmessage(event) {
          console.log('=== RAW EVENT DATA ===');
          console.log('Raw event data:', event.data);
                    
          let streamEvent: StreamEvent;
          try {
            streamEvent = JSON.parse(event.data);
            console.log('Parsed stream event:', streamEvent);
            console.log('Event type:', streamEvent.type);
          } catch (e) {
            console.error('Failed to parse event data:', e);
            return;
          }

          if (streamEvent.type === 'session_created') {
            if (streamEvent.session_id) {
              setCurrentSessionId(streamEvent.session_id);
            }
            return;
          }

          // Handle parallel start event
          if (streamEvent.type === 'parallel_start') {
            console.log('=== PARALLEL STREAMING STARTED ===');
            setIsParallelStreaming(true);
            setShowParallel(true); // ensure visible when parallel starts
            
            setMessages(prevMessages => prevMessages.map(msg => {
              if (msg.id === assistantMessageId) {
                return {
                  ...msg,
                  is_parallel: true,
                  stream_logs: [...(msg.stream_logs || []), streamEvent]
                };
              }
              return msg;
            }));
            return;
          }

          if (streamEvent.type === 'tool_info') {
            console.log('=== TOOL_INFO EVENT RECEIVED ===');
            console.log('Tool event:', streamEvent);
            console.log('Agent:', streamEvent.agent);
            console.log('Tool name:', streamEvent.tool_name);
          }

          setMessages(prevMessages => prevMessages.map(msg => {
            if (msg.id === assistantMessageId) {
              const updatedMsg = { ...msg } as Message & { agent_streams: Record<string, AgentStream> };
              
              // Handle agent-specific events
              if ('agent' in streamEvent && streamEvent.agent) {
                const agentName = streamEvent.agent;
                
                // Initialize agent stream if it doesn't exist
                if (!updatedMsg.agent_streams) {
                  updatedMsg.agent_streams = {} as Record<string, AgentStream>;
                }
                
                if (!updatedMsg.agent_streams[agentName]) {
                  updatedMsg.agent_streams[agentName] = {
                    id: agentName,
                    content: '',
                    status: 'idle',
                    tools: [],
                    logs: []
                  } as AgentStream;
                }
                
                const agentStream = updatedMsg.agent_streams[agentName];
                
                // Update agent stream based on event type
                switch (streamEvent.type) {
                  case 'agent_start':
                    agentStream.status = 'running';
                    agentStream.startTime = (streamEvent as AgentStartEvent).timestamp;
                    agentStream.content = (streamEvent as AgentStartEvent).content || '';
                    agentStream.logs.push(streamEvent as AgentStartEvent);
                    break;
                    
                  case 'content_delta':
                    // Route all deltas to the specific agent section only
                    agentStream.content += (streamEvent as ContentDeltaEvent).delta || '';
                    break;
                    
                  case 'agent_complete':
                    agentStream.status = 'completed';
                    agentStream.endTime = (streamEvent as AgentCompleteEvent).timestamp;
                    if ((streamEvent as AgentCompleteEvent).final_output) {
                      agentStream.content = (streamEvent as AgentCompleteEvent).final_output as string;
                    } else if ((streamEvent as AgentCompleteEvent).content) {
                      agentStream.content = (streamEvent as AgentCompleteEvent).content as string;
                    }
                    agentStream.logs.push(streamEvent as AgentCompleteEvent);

                    // If this is ResearchAgent, convert its response into a tool card at the end
                    if (agentName === 'ResearchAgent') {
                      const researchTool: ToolInfoEvent = {
                        type: 'tool_info',
                        agent: 'ResearchAgent',
                        tool_name: 'Web Research',
                        input: {},
                        output: agentStream.content,
                        timestamp: (streamEvent as AgentCompleteEvent).timestamp
                      } as any;
                      updatedMsg.completed_tools = [...(updatedMsg.completed_tools || []), researchTool];
                    }
                    break;
                    
                  case 'agent_error':
                    agentStream.status = 'error';
                    agentStream.content = (streamEvent as ErrorEvent).content || 'An error occurred';
                    agentStream.endTime = (streamEvent as ErrorEvent).timestamp;
                    agentStream.logs.push(streamEvent as ErrorEvent);
                    break;
                    
                  case 'tool_info':
                    agentStream.tools.push(streamEvent as ToolInfoEvent);
                    break;
                    
                  case 'tool_start':
                  case 'tool_complete':
                    agentStream.logs.push(streamEvent as ToolStartEvent | ToolCompleteEvent);
                    break;
                }
              }
              
              // Handle global message updates (Current steps + final wiring)
              switch (streamEvent.type as any) {
                case 'tool_info':
                  updatedMsg.completed_tools = [...(updatedMsg.completed_tools || []), streamEvent as ToolInfoEvent];
                  break;
                  
                case 'agent_start':
                case 'agent_complete':
                case 'parallel_start': // treat as a log event
                case 'tool_start':
                case 'tool_complete':
                case 'agent_error':
                case 'error':
                  updatedMsg.stream_logs = [...(updatedMsg.stream_logs || []), streamEvent as unknown as LogEvent];
                  break;
                  
                case 'content_delta':
                  // Only update main content live for ReportAgent
                  if ((streamEvent as ContentDeltaEvent).agent === 'ReportAgent') {
                    updatedMsg.content += cleanStreamContent((streamEvent as ContentDeltaEvent).delta || '');
                  }
                  break;
                  
                case 'final_response':
                  // End parallel streaming, commit final content & collapse sections
                  setIsParallelStreaming(false);
                  collapseSections();
                  updatedMsg.content = cleanStreamContent((streamEvent as FinalResponseEvent).content);
                  break;
                  
                case 'stream_complete':
                  isLoadingRef.current = false;
                  setIsLoading(false);
                  setIsParallelStreaming(false);
                  // setIsReportStreaming(false);
                  collapseSections();
                  break;
              }
                                    
              return updatedMsg;
            }
            return msg;
          }));
        },
        onclose() {
          console.log("Stream closed.");
          isLoadingRef.current = false;
          setIsLoading(false);
          setIsParallelStreaming(false);
          // setIsReportStreaming(false);
        },
        onerror(err) {
          console.error("Stream error:", err);
          isLoadingRef.current = false;
          setIsLoading(false);
          setIsParallelStreaming(false);
          // setIsReportStreaming(false);
          setApiError('Streaming failed - backend not available');
          setMessages(prev => prev.map(msg =>
            msg.id === assistantMessageId
              ? { ...msg, content: "Sorry, the AI service is currently unavailable. Please check that the backend server is running on localhost:8001." }
              : msg
          ));
        }
      });
    } catch (error) {
      console.error("Failed to start stream:", error);
      isLoadingRef.current = false;
      setIsLoading(false);
      setIsParallelStreaming(false);
      // setIsReportStreaming(false);
      setApiError('Failed to connect to AI service');
      setMessages(prev => prev.map(msg =>
        msg.id === assistantMessageId
          ? { ...msg, content: "Unable to connect to the AI service. Please ensure the backend server is running on localhost:8001 and try again." }
          : msg
      ));
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const cleanStreamContent = (content: string) => {
    if (!content) return content;
    
    // Remove HTML tags and decode entities
    const stripHtml = (html: string) => {
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      return tmp.textContent || tmp.innerText || '';
    };
  
    const decodeHtml = (html: string) => {
      const txt = document.createElement('textarea');
      txt.innerHTML = html;
      return txt.value;
    };
  
    let cleanContent = content;
    
    if (/<[^>]*>/g.test(cleanContent)) {
      cleanContent = stripHtml(cleanContent);
    }
    
    return decodeHtml(cleanContent);
  };

  // Derived flag: report phase (no parallel streaming, assistant content present)
  const isReportPhase = (msg: Message) => !isParallelStreaming && !!msg.content;

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 relative">
      {/* Header */}
      <div className="border-b border-gray-100 dark:border-gray-900 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-gray-900 dark:bg-gray-100 flex items-center justify-center">
            <Bot className="h-4 w-4 text-white dark:text-gray-900" />
          </div>
          <div>
            <h1 className="text-sm font-medium">Finance Assistant</h1>
            <p className="text-xs text-gray-500">
              {apiError ? 'Offline mode - backend unavailable' : 
               isParallelStreaming ? 'Processing with multiple agents...' :
               'AI-powered financial analysis'}
            </p>
          </div>
        </div>
      </div>

      {/* Messages Area */}
      <div 
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto px-6 py-8"
      >
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in">
            <div className="w-16 h-16 rounded-full bg-gray-50 dark:bg-gray-900 flex items-center justify-center mb-6 animate-float">
              <MessageCircle className="h-8 w-8 text-gray-400" />
            </div>
            <h2 className="text-lg font-medium mb-2 text-gray-900 dark:text-gray-100">
              Start a conversation
            </h2>
            <p className="text-sm text-gray-500 max-w-sm">
              Ask about financial markets, stocks, or economic trends to begin.
            </p>
            {apiError && (
              <div className="mt-4 p-3 bg-gray-100 dark:bg-gray-800 rounded-lg max-w-md">
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  Note: Backend service unavailable. Some features may be limited.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="max-w-6xl mx-auto space-y-8">
          {messages.map((message, index) => (
            <div 
              key={message.id} 
              className={`flex gap-4 animate-slide-up ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              style={{ animationDelay: `${index * 50}ms` }}
            >
              {message.role === 'assistant' && (
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-900 dark:bg-gray-100 flex items-center justify-center mt-1">
                  <Bot className="h-4 w-4 text-white dark:text-gray-900" />
                </div>
              )}
              
              <div className={`max-w-[90%] ${message.role === 'user' ? 'order-last' : ''}`}>
                <div className={`p-4 rounded-2xl transition-all duration-200 ${
                  message.role === 'user' 
                    ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' 
                    : 'bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800'
                }`}>
                  {/* Section Controls */}
                  {message.role === 'assistant' && (
                    <div className="flex flex-wrap gap-2 mb-4">
                      <Button size="sm" variant="ghost" onClick={() => { setShowParallel(true); setShowSteps(true); }}>
                        Expand Sections
                      </Button>
                      {message.is_parallel && (
                        <Button size="sm" variant="ghost" onClick={() => setShowParallel(v => !v)}>
                          {showParallel ? 'Hide' : 'Show'} Parallel Agents
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setShowSteps(v => !v)}>
                        {showSteps ? 'Hide' : 'Show'} Steps
                      </Button>
                    </div>
                  )}

                  {/* Parallel agent streams (DB + Research) side by side */}
                  {message.is_parallel && message.agent_streams && Object.keys(message.agent_streams).length > 0 && isParallelStreaming && showParallel && (
                    <div className="mb-6">
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-sm font-medium text-gray-600 dark:text-gray-400">
                          Multiple agents working in parallel...
                        </div>
                      </div>
                      <ParallelAgentDisplay 
                        agentStreams={Object.fromEntries(Object.entries(message.agent_streams || {}).filter(([k]) => k === 'DatabaseAgent' || k === 'ResearchAgent'))}
                        isStreaming={isParallelStreaming}
                      />
                    </div>
                  )}

                  {/* Remove dedicated ReportAgent streaming section */}

                  {/* Minimal beautiful steps section, open by default */}
                  <div className={showSteps ? '' : 'hidden'}>
                    <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/40 p-3 mb-4">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="inline-block w-2 h-2 rounded-full bg-blue-500" />
                        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 tracking-wide">Processing Steps</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(message.stream_logs || []).map((log, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300">
                            <span className="font-mono text-[10px] uppercase text-gray-500 dark:text-gray-400">{log.type}</span>
                            {log.content && <span className="text-gray-700 dark:text-gray-300">• {log.content}</span>}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Final answer first during report phase */}
                  {isReportPhase(message) && (
                    <div className="whitespace-pre-wrap leading-relaxed text-sm mt-2 mb-3">
                      {message.content}
                      {isLoading && message.id.startsWith('assistant') && messages[messages.length - 1].id === message.id && (
                        <span className="inline-block w-1 h-4 bg-gray-400 animate-pulse ml-1 rounded-sm"></span>
                      )}
                    </div>
                  )}

                  {/* Tools after streaming is done (and below the final message in report phase) */}
                  {message.role === 'assistant' && !isParallelStreaming && message.completed_tools && message.completed_tools.length > 0 && (
                    <div className="space-y-3 mt-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-gray-400">
                        <Settings className="h-3 w-3" />
                        <span>Tools Used ({message.completed_tools.length})</span>
                      </div>
                      <div className="space-y-2">
                        {message.completed_tools.map((tool, index) => (
                          <ToolCallDisplay key={`tool_${tool.timestamp}_${index}`} tool={tool} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Final answer fallback (during earlier phases) */}
                  {!isReportPhase(message) && (
                    <div className="whitespace-pre-wrap leading-relaxed text-sm mt-2">
                      {message.content}
                      {isLoading && message.id.startsWith('assistant') && messages[messages.length - 1].id === message.id && (
                        <span className="inline-block w-1 h-4 bg-gray-400 animate-pulse ml-1 rounded-sm"></span>
                      )}
                    </div>
                  )}
                </div>
                <div className={`text-xs text-gray-400 mt-2 ${message.role === 'user' ? 'text-right' : 'text-left'}`}>
                  {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
                        
              {message.role === 'user' && (
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mt-1">
                  <User className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                </div>
              )}
            </div>
          ))}
        </div>
        <div ref={messagesEndRef} />
      </div>

      {/* Scroll to Bottom Button */}
      {showScrollButton && (
        <button
          onClick={scrollToBottom}
          className="fixed bottom-24 right-6 w-10 h-10 bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center animate-fade-in hover:scale-105 active:scale-95"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}

      {/* Input Area */}
      <div className="border-t border-gray-100 dark:border-gray-900 px-6 py-6">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-end gap-4">
            <div className="flex-1">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={apiError ? "Type a message (offline mode)..." : 
                           isParallelStreaming ? "Agents are processing..." :
                           "Ask about markets, stocks, or trends..."}
                disabled={isLoading}
              />
            </div>
            <Button 
              onClick={handleSendMessage} 
              disabled={isLoading || !input.trim()}
              size="icon"
              className="flex-shrink-0"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
