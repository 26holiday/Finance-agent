'use client';

import { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, Loader2, MessageCircle, ArrowDown, Settings, ChevronDown, ChevronRight, Terminal, Activity, Database, Search } from 'lucide-react';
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
    className={`flex h-12 w-full bg-transparent border-0 border-b border-black dark:border-white px-0 py-4 text-sm transition-all duration-300 placeholder:text-gray-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 font-mono ${className}`}
    {...props}
  />
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  className?: string;
  variant?: "default" | "ghost" | "outline";
  size?: "default" | "sm" | "icon";
}

const Button = ({ className, variant = "default", size = "default", ...props }: ButtonProps) => {
  const baseStyles = "inline-flex items-center justify-center text-sm font-medium transition-all duration-200 focus:outline-none disabled:pointer-events-none disabled:opacity-50 active:scale-95 font-mono";
  const variants = {
    default: "bg-black text-white hover:bg-transparent hover:text-black border border-black dark:bg-white dark:text-black dark:hover:bg-transparent dark:hover:text-white dark:border-white",
    ghost: "hover:bg-transparent hover:text-black border border-transparent hover:border-black dark:hover:text-white dark:hover:border-white",
    outline: "border border-black hover:bg-black hover:text-white dark:border-white dark:hover:bg-white dark:hover:text-black"
  };
  const sizes = {
    default: "h-10 px-4",
    sm: "h-8 px-3 text-xs",
    icon: "h-10 w-10"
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
  
  // UI toggles for sections - steps open by default
  const [showParallel, setShowParallel] = useState(true);
  const [showSteps, setShowSteps] = useState(true); // open by default
  const [showTools, setShowTools] = useState(false);
  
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
    
    const userMessage: Message = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: input.trim(),
      timestamp: new Date().toISOString()
    };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
        
    const assistantMessageId = `assistant_${Date.now()}`;
        
    // Always add assistant message immediately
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
            // Collapse other sections when streaming starts
            setShowTools(false);
                    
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
                  setShowParallel(false);
                  setShowSteps(false);
                  setShowTools(true); // show tools after completion
                  updatedMsg.content = cleanStreamContent((streamEvent as FinalResponseEvent).content);
                  break;
                              
                case 'stream_complete':
                  isLoadingRef.current = false;
                  setIsLoading(false);
                  setIsParallelStreaming(false);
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
        },
        onerror(err) {
          console.error("Stream error:", err);
          isLoadingRef.current = false;
          setIsLoading(false);
          setIsParallelStreaming(false);
          setApiError('Streaming failed - backend not available');
          setMessages(prev => prev.map(msg =>
            msg.id === assistantMessageId
              ? { ...msg, content: "[ERROR] AI service unavailable. Check backend server on localhost:8001." }
              : msg
          ));
        }
      });
    } catch (error) {
      console.error("Failed to start stream:", error);
      isLoadingRef.current = false;
      setIsLoading(false);
      setIsParallelStreaming(false);
      setApiError('Failed to connect to AI service');
      setMessages(prev => prev.map(msg =>
        msg.id === assistantMessageId
          ? { ...msg, content: "[ERROR] Unable to connect to AI service. Ensure backend server is running on localhost:8001." }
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

  return (
    <div className="flex flex-col h-full bg-white dark:bg-black text-black dark:text-white relative">
      {/* Header */}
      <div className="border-b border-black dark:border-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 border border-black dark:border-white flex items-center justify-center">
            <Terminal className="h-4 w-4 text-black dark:text-white" />
          </div>
          <div>
            <h1 className="text-sm font-medium font-mono">FINANCE_AGENT_CLI</h1>
            <p className="text-xs text-gray-500 font-mono">
              {apiError ? '[OFFLINE_MODE] backend unavailable' :
                isParallelStreaming ? '[PROCESSING] multiple agents active...' :
               '[READY] ai-powered financial analysis'}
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
            <div className="w-16 h-16 border border-black dark:border-white flex items-center justify-center mb-6 animate-float">
              <MessageCircle className="h-8 w-8 text-black dark:text-white" />
            </div>
            <h2 className="text-lg font-medium mb-2 font-mono">
              [SYSTEM_READY]
            </h2>
            <p className="text-sm text-gray-500 max-w-sm font-mono">
              Enter financial query to begin analysis
            </p>
            {apiError && (
              <div className="mt-4 p-3 border border-black dark:border-white max-w-md">
                <p className="text-xs text-gray-500 font-mono">
                  [WARNING] Backend service unavailable. Limited functionality.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="max-w-4xl mx-auto space-y-8">
          {messages.map((message, index) => (
            <div 
              key={message.id} 
              className={`flex gap-4 animate-slide-up ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              style={{ animationDelay: `${index * 50}ms` }}
            >
              {message.role === 'assistant' && (
                <div className="flex-shrink-0 w-8 h-8 border border-black dark:border-white flex items-center justify-center mt-1">
                  <Bot className="h-4 w-4 text-black dark:text-white" />
                </div>
              )}
                        
              <div className={`max-w-[85%] ${message.role === 'user' ? 'order-last' : ''}`}>
                <div className={`p-6 transition-all duration-200 border ${
                  message.role === 'user' 
                    ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white' 
                    : 'bg-white dark:bg-black border-black dark:border-white'
                }`}>
                  
                  {/* Assistant message always shows, even when empty */}
                  {message.role === 'assistant' && (
                    <>
                      {/* Section Controls - Individual dropdowns */}
                      {(message.is_parallel || (message.stream_logs && message.stream_logs.length > 0) || (message.completed_tools && message.completed_tools.length > 0)) && (
                        <div className="mb-6 pb-4 border-b border-black dark:border-white">
                          <div className="flex flex-wrap gap-2">
                            {message.is_parallel && (
                              <Button 
                                size="sm" 
                                variant="outline" 
                                onClick={() => setShowParallel(v => !v)}
                                className="text-xs"
                              >
                                {showParallel ? <ChevronDown className="h-3 w-3 mr-1" /> : <ChevronRight className="h-3 w-3 mr-1" />}
                                AGENTS ({Object.keys(message.agent_streams || {}).length})
                              </Button>
                            )}
                            {message.stream_logs && message.stream_logs.length > 0 && (
                              <Button 
                                size="sm" 
                                variant="outline" 
                                onClick={() => setShowSteps(v => !v)}
                                className="text-xs"
                              >
                                {showSteps ? <ChevronDown className="h-3 w-3 mr-1" /> : <ChevronRight className="h-3 w-3 mr-1" />}
                                STEPS ({message.stream_logs.length})
                              </Button>
                            )}
                            {message.completed_tools && message.completed_tools.length > 0 && (
                              <Button 
                                size="sm" 
                                variant="outline" 
                                onClick={() => setShowTools(v => !v)}
                                className="text-xs"
                              >
                                {showTools ? <ChevronDown className="h-3 w-3 mr-1" /> : <ChevronRight className="h-3 w-3 mr-1" />}
                                TOOLS ({message.completed_tools.length})
                              </Button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Parallel agent streams */}
                      {message.is_parallel && message.agent_streams && Object.keys(message.agent_streams).length > 0 && isParallelStreaming && showParallel && (
                        <div className="mb-6">
                          <ParallelAgentDisplay 
                            agentStreams={Object.fromEntries(Object.entries(message.agent_streams || {}).filter(([k]) => k === 'DatabaseAgent' || k === 'ResearchAgent'))}
                            isStreaming={isParallelStreaming}
                          />
                        </div>
                      )}

                      {/* Processing steps section */}
                      {showSteps && message.stream_logs && message.stream_logs.length > 0 && (
                        <div className="mb-6">
                          <div className="border border-black dark:border-white overflow-hidden">
                            <div className="px-4 py-3 border-b border-black dark:border-white">
                              <div className="flex items-center gap-2">
                                <Activity className="h-3 w-3" />
                                <span className="text-xs font-medium font-mono">[PROCESSING_STEPS]</span>
                              </div>
                            </div>
                            <div className="p-4 max-h-48 overflow-y-auto">
                              <div className="space-y-2">
                                {message.stream_logs.map((log, idx) => (
                                  <div key={idx} className="flex items-start gap-3 text-xs font-mono">
                                    <div className="w-16 flex-shrink-0 text-gray-500 uppercase">
                                      {log.type.replace('_', ' ')}
                                    </div>
                                    <div className="flex-1 text-black dark:text-white">
                                      {log.content}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Main content */}
                      <div className="prose prose-sm max-w-none">
                        <div className="whitespace-pre-wrap leading-relaxed text-sm font-mono">
                          {message.content || (isLoading && messages[messages.length - 1].id === message.id && (
                            <span className="text-gray-500">[PROCESSING...]<span className="animate-blink">_</span></span>
                          ))}
                          {isLoading && message.content && message.id.startsWith('assistant') && messages[messages.length - 1].id === message.id && (
                            <span className="inline-block w-1 h-4 bg-black dark:bg-white animate-blink ml-1"></span>
                          )}
                        </div>
                      </div>

                      {/* Tools section */}
                      {showTools && message.completed_tools && message.completed_tools.length > 0 && (
                        <div className="space-y-4 mt-6 pt-4 border-t border-black dark:border-white">
                          <div className="flex items-center gap-2 text-xs font-medium text-black dark:text-white font-mono">
                            <Settings className="h-3 w-3" />
                            <span>[TOOLS_EXECUTED] ({message.completed_tools.length})</span>
                          </div>
                          <div className="space-y-3">
                            {message.completed_tools.map((tool, index) => (
                              <ToolCallDisplay key={`tool_${tool.timestamp}_${index}`} tool={tool} />
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* User message */}
                  {message.role === 'user' && (
                    <div className="prose prose-sm max-w-none">
                      <div className="whitespace-pre-wrap leading-relaxed text-sm font-mono">
                        {message.content}
                      </div>
                    </div>
                  )}
                </div>
                <div className={`text-xs text-gray-500 mt-2 font-mono ${message.role === 'user' ? 'text-right' : 'text-left'}`}>
                  [{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}]
                </div>
              </div>
                                  
              {message.role === 'user' && (
                <div className="flex-shrink-0 w-8 h-8 border border-black dark:border-white flex items-center justify-center mt-1">
                  <User className="h-4 w-4 text-black dark:text-white" />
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
          className="fixed bottom-24 right-6 w-10 h-10 bg-black dark:bg-white text-white dark:text-black border border-black dark:border-white transition-all duration-200 flex items-center justify-center animate-fade-in hover:scale-105 active:scale-95"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}

      {/* Input Area */}
      <div className="border-t border-black dark:border-white px-6 py-6">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-end gap-4">
            <div className="flex-1">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={apiError ? "enter query [offline mode]..." :
                            isParallelStreaming ? "[agents processing...]" :
                           "enter financial query..."}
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
