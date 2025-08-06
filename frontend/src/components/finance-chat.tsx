'use client';

import { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, Loader2, Database, Search, FileText, Clock, CheckCircle, XCircle, Zap, ExternalLink, Eye, Activity } from 'lucide-react';

// Basic UI Components
const Input = ({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { className?: string }) => (
  <input 
    className={`flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    {...props}
  />
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  className?: string;
  variant?: "default" | "outline" | "ghost";
  size?: "default" | "sm" | "lg";
}

const Button = ({ className, variant = "default", size = "default", ...props }: ButtonProps) => {
  const baseStyles = "inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";
  const variants = {
    default: "bg-primary text-primary-foreground hover:bg-primary/90",
    outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
    ghost: "hover:bg-accent hover:text-accent-foreground"
  };
  const sizes = {
    default: "h-10 px-4 py-2",
    sm: "h-9 rounded-md px-3",
    lg: "h-11 rounded-md px-8"
  };
  
  return (
    <button 
      className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  );
};

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
  children: React.ReactNode;
}

const Card = ({ className, children, ...props }: CardProps) => (
  <div className={`rounded-lg border bg-card text-card-foreground shadow-sm ${className}`} {...props}>
    {children}
  </div>
);

interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
  variant?: "default" | "secondary" | "success" | "error" | "warning";
  children: React.ReactNode;
}

const Badge = ({ className, variant = "default", children, ...props }: BadgeProps) => {
  const variants = {
    default: "bg-primary text-primary-foreground",
    secondary: "bg-secondary text-secondary-foreground",
    success: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
    error: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
    warning: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200"
  };
  
  return (
    <div className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors ${variants[variant]} ${className}`} {...props}>
      {children}
    </div>
  );
};

// Enhanced Type Definitions
interface WebsiteVisit {
  url: string;
  title?: string;
  content_length?: number;
  timestamp: string;
}

interface SQLQuery {
  query: string;
  execution_time_ms?: number;
  rows_returned?: number;
  timestamp: string;
}

interface ToolCall {
  id: string;
  tool_name: string;
  parameters: Record<string, any>;
  timestamp: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: Record<string, any>;
  error?: string;
  execution_time_ms?: number;
  websites_visited: WebsiteVisit[];
  sql_queries: SQLQuery[];
}

interface ChatResponse {
  response: string;
  session_id: string;
  timestamp: string;
  tools_used: ToolCall[];
  execution_time_ms: number;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  tools_used?: ToolCall[];
  execution_time_ms?: number;
}

// Enhanced Tool Display Component
const ToolDisplay = ({ tool }: { tool: ToolCall }) => {
  const [expanded, setExpanded] = useState(false);

  const getToolIcon = (toolName: string) => {
    switch (toolName) {
      case 'research_financial_topic': return <Search className="h-4 w-4" />;
      case 'query_financial_database': return <Database className="h-4 w-4" />;
      case 'analyze_data': return <FileText className="h-4 w-4" />;
      default: return <Zap className="h-4 w-4" />;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed': return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'failed': return <XCircle className="h-4 w-4 text-red-500" />;
      case 'running': return <Loader2 className="h-4 w-4 animate-spin text-blue-500" />;
      default: return <Clock className="h-4 w-4 text-gray-500" />;
    }
  };

  const getStatusVariant = (status: string): "default" | "secondary" | "success" | "error" | "warning" => {
    switch (status) {
      case 'completed': return 'success';
      case 'failed': return 'error';
      case 'running': return 'warning';
      default: return 'secondary';
    }
  };

  return (
    <Card className="mb-3 border-l-4 border-l-blue-500">
      <div className="p-3">
        <div className="flex items-start justify-between mb-2">
          <div className="flex items-center gap-2">
            {getToolIcon(tool.tool_name)}
            <span className="font-medium text-sm">{tool.tool_name.replace(/_/g, ' ')}</span>
            {getStatusIcon(tool.status)}
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={getStatusVariant(tool.status)}>
              {tool.status}
            </Badge>
            {tool.execution_time_ms && (
              <Badge variant="secondary">
                <Activity className="h-3 w-3 mr-1" />
                {tool.execution_time_ms}ms
              </Badge>
            )}
          </div>
        </div>
        
        {/* Tool Summary */}
        <div className="flex items-center gap-4 text-xs text-muted-foreground mb-2">
          {tool.websites_visited && tool.websites_visited.length > 0 && (
            <span className="flex items-center gap-1">
              <ExternalLink className="h-3 w-3" />
              {tool.websites_visited.length} website{tool.websites_visited.length !== 1 ? 's' : ''}
            </span>
          )}
          {tool.sql_queries && tool.sql_queries.length > 0 && (
            <span className="flex items-center gap-1">
              <Database className="h-3 w-3" />
              {tool.sql_queries.length} quer{tool.sql_queries.length !== 1 ? 'ies' : 'y'}
            </span>
          )}
          <span className="text-xs text-gray-500">
            {new Date(tool.timestamp).toLocaleTimeString()}
          </span>
        </div>

        {/* Expandable Details */}
        {((tool.websites_visited && tool.websites_visited.length > 0) || (tool.sql_queries && tool.sql_queries.length > 0)) && (
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={() => setExpanded(!expanded)}
            className="mb-2 h-6 px-2 text-xs"
          >
            <Eye className="h-3 w-3 mr-1" />
            {expanded ? 'Hide' : 'Show'} Details
          </Button>
        )}

        {expanded && (
          <div className="mt-3 space-y-3">
            {/* Websites Visited */}
            {tool.websites_visited && tool.websites_visited.length > 0 && (
              <div>
                <h4 className="text-sm font-medium mb-2 flex items-center gap-1">
                  <ExternalLink className="h-4 w-4" />
                  Websites Visited
                </h4>
                <div className="space-y-2">
                  {tool.websites_visited.map((visit, idx) => (
                    <Card key={idx} className="p-2 bg-muted/50">
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <a 
                            href={visit.url} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="text-sm text-blue-600 hover:text-blue-800 hover:underline break-all"
                          >
                            {visit.url}
                          </a>
                          {visit.title && (
                            <p className="text-xs text-muted-foreground mt-1 truncate">
                              {visit.title}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1 ml-2">
                          {visit.content_length && (
                            <Badge variant="secondary" className="text-xs">
                              {visit.content_length} chars
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {new Date(visit.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* SQL Queries */}
            {tool.sql_queries && tool.sql_queries.length > 0 && (
              <div>
                <h4 className="text-sm font-medium mb-2 flex items-center gap-1">
                  <Database className="h-4 w-4" />
                  SQL Queries Executed
                </h4>
                <div className="space-y-2">
                  {tool.sql_queries.map((query, idx) => (
                    <Card key={idx} className="p-2 bg-muted/50">
                      <div className="flex items-start justify-between mb-2">
                        <code className="text-xs bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded flex-1 mr-2 break-all">
                          {query.query}
                        </code>
                        <div className="flex flex-col items-end gap-1">
                          {query.execution_time_ms !== undefined && (
                            <Badge variant="secondary" className="text-xs">
                              {query.execution_time_ms}ms
                            </Badge>
                          )}
                          {query.rows_returned !== undefined && (
                            <Badge variant="secondary" className="text-xs">
                              {query.rows_returned} rows
                            </Badge>
                          )}
                        </div>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {new Date(query.timestamp).toLocaleTimeString()}
                      </span>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
};

// Main Chat Interface
interface FinanceChatProps {
  sessionId?: string | null;
}

export default function FinanceChat({ sessionId }: FinanceChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(sessionId || null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Load session messages when sessionId changes
  useEffect(() => {
    if (sessionId && sessionId !== currentSessionId) {
      setCurrentSessionId(sessionId);
      loadSessionMessages(sessionId);
    } else if (!sessionId && currentSessionId) {
      // New session
      setMessages([]);
      setCurrentSessionId(null);
    }
  }, [sessionId]);

  const loadSessionMessages = async (sessionId: string) => {
    try {
      const response = await fetch(`http://localhost:8001/sessions/${sessionId}/messages`);
      if (response.ok) {
        const data = await response.json();
        const loadedMessages: Message[] = data.messages.map((msg: any) => ({
          id: msg.id || `msg_${Date.now()}_${Math.random()}`,
          role: msg.role,
          content: msg.content,
          timestamp: msg.timestamp,
          tools_used: msg.tools_used || [],
          execution_time_ms: msg.execution_time_ms
        }));
        setMessages(loadedMessages);
      }
    } catch (error) {
      console.error('Failed to load session messages:', error);
    }
  };

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: Message = {
      id: `user_${Date.now()}_${Math.random()}`,
      role: 'user',
      content: input.trim(),
      timestamp: new Date().toISOString()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('http://localhost:8001/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: userMessage.content,
          session_id: currentSessionId,
          user_id: 'web_user'
        }),
      });

      if (response.ok) {
        const chatResponse: ChatResponse = await response.json();
        
        // Update current session ID if it was auto-generated
        if (!currentSessionId) {
          setCurrentSessionId(chatResponse.session_id);
        }

        const assistantMessage: Message = {
          id: `assistant_${Date.now()}_${Math.random()}`,
          role: 'assistant',
          content: chatResponse.response,
          timestamp: chatResponse.timestamp,
          tools_used: chatResponse.tools_used || [],
          execution_time_ms: chatResponse.execution_time_ms
        };

        setMessages(prev => [...prev, assistantMessage]);
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      console.error('Error sending message:', error);
      const errorMessage: Message = {
        id: `error_${Date.now()}_${Math.random()}`,
        role: 'assistant',
        content: `Error: ${error instanceof Error ? error.message : 'Failed to send message. Please try again.'}`,
        timestamp: new Date().toISOString()
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="text-center text-muted-foreground py-8">
            <Bot className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium mb-2">Welcome to Finance Agent</p>
            <p className="text-sm">Ask me about financial markets, stock analysis, or economic trends!</p>
          </div>
        )}

        {messages.map((message) => (
          <div key={message.id} className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {message.role === 'assistant' && (
              <div className="flex-shrink-0">
                <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                  <Bot className="h-4 w-4 text-primary-foreground" />
                </div>
              </div>
            )}
            
            <div className={`max-w-[80%] ${message.role === 'user' ? 'order-first' : ''}`}>
              <Card className={`p-3 ${message.role === 'user' ? 'bg-primary text-primary-foreground ml-auto' : 'bg-muted'}`}>
                <div className="whitespace-pre-wrap text-sm">{message.content}</div>
                
                {/* Execution Time for Assistant Messages */}
                {message.role === 'assistant' && message.execution_time_ms && (
                  <div className="mt-2 pt-2 border-t border-muted-foreground/20">
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <Activity className="h-3 w-3" />
                      Total execution time: {message.execution_time_ms}ms
                    </span>
                  </div>
                )}
              </Card>
              
              {/* Tool Usage Details */}
              {message.role === 'assistant' && message.tools_used && message.tools_used.length > 0 && (
                <div className="mt-3">
                  <h3 className="text-sm font-medium mb-2 text-muted-foreground">
                    Tools Used ({message.tools_used.length})
                  </h3>
                  {message.tools_used.map((tool) => (
                    <ToolDisplay key={tool.id} tool={tool} />
                  ))}
                </div>
              )}
              
              <div className="text-xs text-muted-foreground mt-1">
                {new Date(message.timestamp).toLocaleTimeString()}
              </div>
            </div>
            
            {message.role === 'user' && (
              <div className="flex-shrink-0">
                <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center">
                  <User className="h-4 w-4" />
                </div>
              </div>
            )}
          </div>
        ))}
        
        {/* Loading Indicator */}
        {isLoading && (
          <div className="flex gap-3 justify-start">
            <div className="flex-shrink-0">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                <Bot className="h-4 w-4 text-primary-foreground" />
              </div>
            </div>
            <Card className="p-3 bg-muted">
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-sm">Analyzing your request...</span>
              </div>
            </Card>
          </div>
        )}
        
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="border-t p-4">
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Ask about financial markets, stocks, or economic trends..."
            disabled={isLoading}
            className="flex-1"
          />
          <Button onClick={sendMessage} disabled={isLoading || !input.trim()}>
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
