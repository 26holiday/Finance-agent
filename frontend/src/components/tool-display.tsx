'use client';

import { useState, useEffect } from 'react';
import { ChevronDown, ChevronRight, Database, Search, Calendar, FileText, Settings, Circle, CheckCircle, AlertCircle, Loader2, Activity, Play, Square, AlertTriangle, Users, Zap, Clock, Eye, EyeOff, Terminal } from 'lucide-react';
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

type AIToolStatus = 'pending' | 'running' | 'completed' | 'error';

const AITool = ({ children }: { children: React.ReactNode }) => (
  <div className="border border-black dark:border-white bg-white dark:bg-black overflow-hidden transition-all duration-200">
    {children}
  </div>
);

const AIToolHeader = ({
  status,
  name,
  description
}: {
  status: AIToolStatus;
  name: React.ReactNode;
  description: string;
}) => {
  const getStatusIcon = () => {
    switch (status) {
      case 'pending':
        return <Circle className="h-3 w-3 text-gray-500" />;
      case 'running':
        return <Loader2 className="h-3 w-3 text-black dark:text-white animate-spin" />;
      case 'completed':
        return <CheckCircle className="h-3 w-3 text-black dark:text-white" />;
      case 'error':
        return <AlertCircle className="h-3 w-3 text-gray-500" />;
    }
  };

  return (
    <div className="px-4 py-3 border-b border-black dark:border-white">
      <div className="flex items-center gap-3">
        <div className="flex-shrink-0">
          {getStatusIcon()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-black dark:text-white truncate font-mono">
            {name}
          </div>
          <div className="text-xs text-gray-500 truncate font-mono">
            {description}
          </div>
        </div>
      </div>
    </div>
  );
};

const AIToolContent = ({ children }: { children: React.ReactNode }) => (
  <div className="p-4 space-y-4">
    {children}
  </div>
);

const AIToolParameters = ({ parameters }: { parameters: Record<string, any> }) => (
  <div className="space-y-3">
    <div className="text-xs font-medium text-gray-500 uppercase tracking-wide font-mono">
      [PARAMETERS]
    </div>
    <div className="border border-black dark:border-white overflow-hidden">
      <div className="max-h-48 overflow-y-auto">
        <div className="p-3 space-y-3">
          {Object.entries(parameters).map(([key, value]) => (
            <div key={key} className="grid grid-cols-3 gap-3 text-xs">
              <div className="font-medium text-gray-500 capitalize font-mono">
                {key.replace(/_/g, ' ')}
              </div>
              <div className="col-span-2 font-mono bg-white dark:bg-black border border-black dark:border-white px-2 py-1 max-h-20 overflow-y-auto">
                <pre className="whitespace-pre-wrap break-all text-black dark:text-white">
                  {typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)}
                </pre>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

const AIToolResult = ({ result }: { result: string }) => (
  <div className="space-y-3">
    <div className="text-xs font-medium text-gray-500 uppercase tracking-wide font-mono">
      [RESULT]
    </div>
    <div className="border border-black dark:border-white overflow-hidden">
      <div className="max-h-48 overflow-y-auto p-3">
        <div className="text-sm text-black dark:text-white whitespace-pre-wrap leading-relaxed font-mono">
          {result}
        </div>
      </div>
    </div>
  </div>
);

export const ToolCallDisplay = ({ tool }: { tool: ToolInfoEvent }) => {
  const getToolStatus = (): AIToolStatus => {
    if (tool.output === "Executing tool..." || tool.output.includes("executing")) {
      return 'running';
    }
    if (tool.output.toLowerCase().includes('error') ||
        tool.output.toLowerCase().includes('failed') ||
        tool.output.toLowerCase().includes('exception')) {
      return 'error';
    }
    if (tool.output && tool.output !== "Executing tool...") {
      return 'completed';
    }
    return 'pending';
  };

  const getDisplayToolName = (toolName: string): string => {
    const toolMappings: Record<string, string> = {
      'query': 'DATABASE_QUERY',
      'repl': 'DATABASE_QUERY', 
      'postgres_query': 'POSTGRESQL_QUERY',
      'research_financial_topic': 'FINANCIAL_RESEARCH',
      'web_search': 'WEB_SEARCH',
      'WebSearchTool': 'WEB_SEARCH',
      'get_current_date': 'GET_CURRENT_DATE',
      'unknown': 'DATABASE_TOOL',
      'UnknownTool': 'DATABASE_TOOL',
      'Unknown Tool': 'DATABASE_TOOL',
      'Unknown Function': 'DATABASE_FUNCTION',
      'Generic Tool': 'SYSTEM_TOOL'
    };

    if (toolMappings[toolName]) {
      return toolMappings[toolName];
    }

    const lowerToolName = toolName.toLowerCase();
    for (const [key, value] of Object.entries(toolMappings)) {
      if (lowerToolName.includes(key.toLowerCase())) {
        return value;
      }
    }

    return toolName
      .replace(/_/g, ' ')
      .replace(/([A-Z])/g, ' $1')
      .toUpperCase()
      .trim() || 'TOOL';
  };

  const getAgentDescription = (agent: string): string => {
    const descriptions: Record<string, string> = {
      'DatabaseAgent': 'FINANCIAL_DATABASE',
      'ResearchAgent': 'WEB_RESEARCH',
      'ResearchAgentGemini': 'AI_RESEARCH',
      'ReportAgent': 'REPORT_GENERATION',
      'TriageAgent': 'QUERY_ANALYSIS'
    };
      
    return descriptions[agent] || agent.replace('Agent', '').toUpperCase();
  };

  const hasValidInput = (input: any): boolean => {
    if (input === null || input === undefined) return false;
    if (typeof input !== 'object') return true;
    if (Array.isArray(input)) return input.length > 0;
    const keys = Object.keys(input);
    if (keys.length === 0) return false;
    return Object.values(input).some(value => 
      value !== null &&
      value !== undefined &&
      value !== '' &&
      !(Array.isArray(value) && value.length === 0)
    );
  };

  const getCleanParameters = (input: any): Record<string, unknown> => {
    if (!input) return {};
    if (typeof input !== 'object') {
      return { value: input };
    }
    if (Array.isArray(input)) {
      return input.length > 0 ? { items: input } : {};
    }
    
    const cleaned: Record<string, unknown> = {};
    Object.entries(input).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') return;
      if (Array.isArray(value) && value.length === 0) return;
      if (typeof value === 'object' && Object.keys(value as object).length === 0) return;
      
      const cleanKey = key
        .replace(/_/g, ' ')
        .replace(/([A-Z])/g, ' $1')
        .toUpperCase()
        .trim();
      
      cleaned[cleanKey || key] = value;
    });
    
    return cleaned;
  };

  const getFormattedResult = (): string | null => {
    if (!tool.output || tool.output === "Executing tool...") {
      return null;
    }
    
    const cleanResults: Record<string, string> = {
      'Tool executed successfully': '[EXECUTION_COMPLETED]',
      'Function executed successfully': '[QUERY_EXECUTED_SUCCESSFULLY]',
      'Web search completed successfully': '[SEARCH_COMPLETED]',
      'Web search completed': '[SEARCH_COMPLETED]'
    };
    
    return cleanResults[tool.output] || tool.output;
  };

  const getToolIcon = () => {
    const displayName = getDisplayToolName(tool.tool_name);
    
    if (displayName.includes('DATABASE') || displayName.includes('QUERY')) return <Database className="h-3 w-3" />;
    if (displayName.includes('SEARCH') || displayName.includes('RESEARCH')) return <Search className="h-3 w-3" />;
    if (displayName.includes('DATE') || displayName.includes('TIME')) return <Calendar className="h-3 w-3" />;
    if (displayName.includes('REPORT')) return <FileText className="h-3 w-3" />;
    
    return <Terminal className="h-3 w-3" />;
  };

  const status = getToolStatus();
  const displayName = getDisplayToolName(tool.tool_name);
  const agentDescription = getAgentDescription(tool.agent);
  const hasInput = hasValidInput(tool.input);
  const cleanParameters = getCleanParameters(tool.input);
  const formattedResult = getFormattedResult();

  return (
    <div className="animate-slide-up">
      <AITool>
        <AIToolHeader
          status={status}
          name={
            <div className="flex items-center gap-2">
              {getToolIcon()}
              <span>{displayName}</span>
            </div>
          }
          description={`${agentDescription} • [${new Date(tool.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}]`}
        />
        <AIToolContent>
          {hasInput && Object.keys(cleanParameters).length > 0 && (
            <AIToolParameters parameters={cleanParameters} />
          )}
          
          {formattedResult && (
            <AIToolResult result={formattedResult} />
          )}
          
          {tool.input?.sql && (
            <div className="space-y-3">
              <div className="text-xs font-medium text-gray-500 uppercase tracking-wide font-mono">
                [SQL_QUERY]
              </div>
              <div className="bg-black dark:bg-white border border-black dark:border-white overflow-hidden">
                <div className="max-h-48 overflow-y-auto p-3">
                  <pre className="text-sm font-mono text-white dark:text-black whitespace-pre-wrap">
                    {tool.input.sql}
                  </pre>
                </div>
              </div>
            </div>
          )}
          
          {tool.input?.query && displayName.includes('SEARCH') && (
            <div className="space-y-3">
              <div className="text-xs font-medium text-gray-500 uppercase tracking-wide font-mono">
                [SEARCH_QUERY]
              </div>
              <div className="border border-black dark:border-white p-3">
                <code className="text-sm text-black dark:text-white font-mono">{tool.input.query}</code>
              </div>
            </div>
          )}
        </AIToolContent>
      </AITool>
    </div>
  );
};

// Agent Stream Components
const getStatusColor = (status: AgentStream['status']) => {
  switch (status) {
    case 'running': return 'border-black dark:border-white bg-white dark:bg-black';
    case 'completed': return 'border-black dark:border-white bg-white dark:bg-black';
    case 'error': return 'border-black dark:border-white bg-white dark:bg-black';
    default: return 'border-black dark:border-white bg-white dark:bg-black';
  }
};

const getStatusIcon = (status: AgentStream['status']) => {
  switch (status) {
    case 'running': return <Loader2 className="h-4 w-4 animate-spin text-black dark:text-white" />;
    case 'completed': return <CheckCircle className="h-4 w-4 text-black dark:text-white" />;
    case 'error': return <AlertCircle className="h-4 w-4 text-gray-500" />;
    default: return <Circle className="h-4 w-4 text-gray-500" />;
  }
};

const calculateDuration = (start?: string, end?: string) => {
  if (!start) return null;
  const startTime = new Date(start).getTime();
  const endTime = end ? new Date(end).getTime() : Date.now();
  const duration = (endTime - startTime) / 1000;
  return `${duration.toFixed(1)}s`;
};

const formatAgentName = (id: string) => {
  return id.replace(/Agent$/, '').replace(/([A-Z])/g, ' $1').trim().toUpperCase();
};

const AgentStreamCard = ({ stream }: { stream: AgentStream }) => {
  const [isToolsOpen, setIsToolsOpen] = useState(false);

  return (
    <div className={`border transition-all duration-300 ${getStatusColor(stream.status)}`}>
      {/* Header */}
      <div className="p-4 border-b border-black dark:border-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {getStatusIcon(stream.status)}
            <h3 className="font-medium text-black dark:text-white font-mono">[{formatAgentName(stream.id)}]</h3>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500 font-mono">
            <Clock className="h-3 w-3" />
            <span>{calculateDuration(stream.startTime, stream.endTime) ?? '...'}</span>
          </div>
        </div>
      </div>
      
      {/* Content */}
      <div className="p-4 space-y-4">
        {/* Agent's Content */}
        <div className="max-h-48 overflow-y-auto">
          <div className="whitespace-pre-wrap text-sm text-black dark:text-white leading-relaxed font-mono">
            {stream.content || (stream.status === 'running' && 
              <span className="text-gray-500 flex items-center gap-2">
                <Loader2 className="h-3 w-3 animate-spin" />
                [PROCESSING...]
              </span>
            )}
          </div>
        </div>
        
        {/* Tools Section */}
        {stream.tools.length > 0 && (
          <div className="space-y-3 pt-3 border-t border-black dark:border-white">
            <button 
              onClick={() => setIsToolsOpen(!isToolsOpen)}
              className="w-full flex items-center justify-between text-xs font-medium text-gray-500 hover:text-black dark:hover:text-white transition-colors duration-200 font-mono"
            >
              <span>[TOOLS_USED] ({stream.tools.length})</span>
              {isToolsOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
            {isToolsOpen && (
              <div className="space-y-3 animate-fade-in">
                {stream.tools.map((tool, index) => (
                  <ToolCallDisplay key={index} tool={tool} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const ParallelAgentDisplay = ({
  agentStreams,
  isStreaming
}: {
  agentStreams: Record<string, AgentStream>;
  isStreaming: boolean;
}) => {
  const activeStreams = Object.values(agentStreams);
  
  if (!isStreaming && activeStreams.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-medium text-gray-500 font-mono">
        <Users className="h-4 w-4" />
        <span>[PARALLEL_AGENTS_ACTIVE]</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fade-in">
        {activeStreams.map((stream) => (
          <AgentStreamCard key={stream.id} stream={stream} />
        ))}
      </div>
    </div>
  );
};

export const EnhancedMessageDisplay = ({ 
  message, 
  isLoading 
}: { 
  message: {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    timestamp: string;
    stream_logs?: LogEvent[];
    completed_tools?: ToolInfoEvent[];
  };
  isLoading?: boolean;
}) => {
  const [showTools, setShowTools] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const renderMessageContent = (content: string) => {
    // Remove HTML tags and decode HTML entities
    const stripHtml = (html: string) => {
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      return tmp.textContent || tmp.innerText || '';
    };

    // Decode HTML entities
    const decodeHtml = (html: string) => {
      const txt = document.createElement('textarea');
      txt.innerHTML = html;
      return txt.value;
    };

    // Clean the content
    let cleanContent = content;
    
    // If content contains HTML tags, strip them
    if (/<[^>]*>/g.test(cleanContent)) {
      cleanContent = stripHtml(cleanContent);
    }
    
    // Decode any HTML entities
    cleanContent = decodeHtml(cleanContent);
    
    return cleanContent;
  };

  return (
    <div className="space-y-4">
      <div className="whitespace-pre-wrap leading-relaxed text-sm font-mono">
        {renderMessageContent(message.content)}
        {isLoading && message.role === 'assistant' && (
          <span className="inline-block w-1 h-4 bg-black dark:bg-white animate-blink ml-1"></span>
        )}
      </div>
      
      {message.role === 'assistant' && message.completed_tools && message.completed_tools.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-gray-500 font-mono">
              <Settings className="h-3 w-3" />
              <span>[TOOLS] ({message.completed_tools.length})</span>
            </div>
            <button
              onClick={() => setShowTools(!showTools)}
              className="flex items-center gap-1 text-xs text-gray-500 hover:text-black dark:hover:text-white transition-colors duration-200 p-1"
            >
              {showTools ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
          </div>
          
          <div className={`transition-all duration-300 ease-in-out ${showTools ? 'opacity-100 max-h-none' : 'opacity-0 max-h-0 overflow-hidden'}`}>
            <div className="space-y-3">
              {message.completed_tools.map((tool, index) => (
                <ToolCallDisplay key={`tool_${tool.timestamp}_${index}`} tool={tool} />
              ))}
            </div>
          </div>
        </div>
      )}

      {message.role === 'assistant' && message.stream_logs && message.stream_logs.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-gray-500 font-mono">
              <Activity className="h-3 w-3" />
              <span>[PROCESSING_STEPS] ({message.stream_logs.length})</span>
            </div>
            <button
              onClick={() => setShowLogs(!showLogs)}
              className="flex items-center gap-1 text-xs text-gray-500 hover:text-black dark:hover:text-white transition-colors duration-200 p-1"
            >
              {showLogs ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
          </div>
          
          <div className={`transition-all duration-300 ease-in-out ${showLogs ? 'opacity-100 max-h-none' : 'opacity-0 max-h-0 overflow-hidden'}`}>
            <div className="border border-black dark:border-white overflow-hidden">
              <div className="max-h-48 overflow-y-auto p-3">
                <div className="space-y-2">
                  {message.stream_logs.map((log, index) => (
                    <div key={`log_${log.timestamp}_${index}`} className="flex items-start gap-3 text-xs font-mono">
                      <div className="w-20 flex-shrink-0 text-gray-500 uppercase">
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
        </div>
      )}
    </div>
  );
};
