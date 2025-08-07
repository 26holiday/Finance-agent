'use client';

import { useState, useEffect } from 'react';
import { ChevronDown, ChevronRight, Database, Search, Calendar, FileText, Settings, Circle, CheckCircle, AlertCircle, Loader2, Activity, Play, Square, AlertTriangle, Users, Zap, Clock } from 'lucide-react';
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


// (Your existing ToolCallDisplay, AITool components, etc., would be here)
// I've included them here for completeness.

type AIToolStatus = 'pending' | 'running' | 'completed' | 'error';

const AITool = ({ children }: { children: React.ReactNode }) => (
  <div className="border border-gray-100 dark:border-gray-800 rounded-lg bg-white dark:bg-gray-900 overflow-hidden transition-all duration-200">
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
        return <Circle className="h-3 w-3 text-gray-300 dark:text-gray-700" />;
      case 'running':
        return <Loader2 className="h-3 w-3 text-gray-600 dark:text-gray-400 animate-spin" />;
      case 'completed':
        return <CheckCircle className="h-3 w-3 text-green-500" />;
      case 'error':
        return <AlertCircle className="h-3 w-3 text-red-500" />;
    }
  };

  return (
    <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800">
      <div className="flex items-center gap-3">
        <div className="flex-shrink-0">
          {getStatusIcon()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
            {name}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
            {description}
          </div>
        </div>
      </div>
    </div>
  );
};

const AIToolContent = ({ children }: { children: React.ReactNode }) => (
  <div className="p-4 space-y-3 bg-gray-50/50 dark:bg-gray-800/20">
    {children}
  </div>
);

const AIToolParameters = ({ parameters }: { parameters: Record<string, any> }) => (
  <div className="space-y-2">
    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
      Parameters
    </div>
    <div className="bg-white dark:bg-gray-900 rounded-md p-3 space-y-2 border border-gray-200 dark:border-gray-700">
      {Object.entries(parameters).map(([key, value]) => (
        <div key={key} className="grid grid-cols-3 gap-2">
          <div className="text-xs font-medium text-gray-600 dark:text-gray-400 col-span-1 capitalize">
            {key.replace(/_/g, ' ')}
          </div>
          <div className="text-sm text-gray-900 dark:text-gray-100 font-mono bg-gray-50 dark:bg-gray-800 rounded px-2 py-1 col-span-2 whitespace-pre-wrap break-all">
            {typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)}
          </div>
        </div>
      ))}
    </div>
  </div>
);

const AIToolResult = ({ result }: { result: string }) => (
  <div className="space-y-2">
    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
      Result
    </div>
    <div className="bg-white dark:bg-gray-900 rounded-md p-3 border border-gray-200 dark:border-gray-700">
      <div className="text-sm text-gray-900 dark:text-gray-100 whitespace-pre-wrap">
        {result}
      </div>
    </div>
  </div>
);

export const ToolCallDisplay = ({ tool }: { tool: ToolInfoEvent }) => {
  // ... Assuming your ToolCallDisplay component is complete ...
  // This is a minimal version for demonstration.
  return (
    <AITool>
      <AIToolHeader status="completed" name={tool.tool_name} description={`Executed by ${tool.agent}`} />
      <AIToolContent>
        {tool.input && Object.keys(tool.input).length > 0 && <AIToolParameters parameters={tool.input} />}
        {tool.output && <AIToolResult result={tool.output} />}
      </AIToolContent>
    </AITool>
  );
};

// ==================================================================
// == NEW COMPONENT: ParallelAgentDisplay (and its helper card)
// ==================================================================

const getStatusColor = (status: AgentStream['status']) => {
  switch (status) {
    case 'running': return 'border-yellow-400 bg-yellow-50 dark:bg-yellow-900/20';
    case 'completed': return 'border-green-400 bg-green-50 dark:bg-green-900/20';
    case 'error': return 'border-red-400 bg-red-50 dark:bg-red-900/20';
    default: return 'border-gray-200 dark:border-gray-700';
  }
};

const getStatusIcon = (status: AgentStream['status']) => {
  switch (status) {
    case 'running': return <Loader2 className="h-4 w-4 animate-spin text-yellow-500" />;
    case 'completed': return <CheckCircle className="h-4 w-4 text-green-500" />;
    case 'error': return <AlertCircle className="h-4 w-4 text-red-500" />;
    default: return <Circle className="h-4 w-4 text-gray-400" />;
  }
};

const calculateDuration = (start?: string, end?: string) => {
  if (!start) return null;
  const startTime = new Date(start).getTime();
  const endTime = end ? new Date(end).getTime() : Date.now();
  const duration = (endTime - startTime) / 1000;
  return `${duration.toFixed(2)}s`;
};

const formatAgentName = (id: string) => {
    return id.replace(/Agent$/, '').replace(/([A-Z])/g, ' $1').trim();
};


const AgentStreamCard = ({ stream }: { stream: AgentStream }) => {
    const [isToolsOpen, setIsToolsOpen] = useState(true);

    return (
        <div className={`border rounded-lg overflow-hidden transition-all duration-300 ${getStatusColor(stream.status)}`}>
            {/* Header */}
            <div className="p-4 border-b border-inherit">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        {getStatusIcon(stream.status)}
                        <h3 className="font-medium text-gray-800 dark:text-gray-200">{formatAgentName(stream.id)}</h3>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                        <Clock className="h-3 w-3" />
                        <span>{calculateDuration(stream.startTime, stream.endTime) ?? '...'}</span>
                    </div>
                </div>
            </div>

            {/* Content & Tools */}
            <div className="p-4 space-y-4">
                {/* Agent's Synthesized Content */}
                <div className="whitespace-pre-wrap text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                    {stream.content || (stream.status === 'running' && <span className="text-gray-400">Processing...</span>)}
                </div>

                {/* Tools Section */}
                {stream.tools.length > 0 && (
                    <div className="space-y-2">
                        <button 
                            onClick={() => setIsToolsOpen(!isToolsOpen)}
                            className="w-full flex items-center justify-between text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                        >
                           <span>Tools Used ({stream.tools.length})</span>
                           {isToolsOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                        {isToolsOpen && (
                            <div className="pt-2 space-y-3 animate-fade-in">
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
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fade-in">
      {activeStreams.map((stream) => (
        <AgentStreamCard key={stream.id} stream={stream} />
      ))}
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
  const [showTools, setShowTools] = useState(true);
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
      <div className="whitespace-pre-wrap leading-relaxed text-sm">
        {renderMessageContent(message.content)}
        {isLoading && message.role === 'assistant' && (
          <span className="inline-block w-1 h-4 bg-gray-400 animate-pulse ml-1 rounded-sm"></span>
        )}
      </div>
      
      {message.role === 'assistant' && message.completed_tools && message.completed_tools.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-gray-400">
              <Settings className="h-3 w-3" />
              <span>Tools ({message.completed_tools.length})</span>
            </div>
            <button
              onClick={() => setShowTools(!showTools)}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors duration-200 p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              {showTools ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
          </div>
          
          <div className={`transition-all duration-300 ease-in-out ${showTools ? 'opacity-100 max-h-none' : 'opacity-0 max-h-0 overflow-hidden'}`}>
            <div className="space-y-2">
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
            <div className="flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-gray-400">
              <Activity className="h-3 w-3" />
              <span>Processing Steps ({message.stream_logs.length})</span>
            </div>
            <button
              onClick={() => setShowLogs(!showLogs)}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors duration-200 p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              {showLogs ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
          </div>
          
          <div className={`transition-all duration-300 ease-in-out ${showLogs ? 'opacity-100 max-h-none' : 'opacity-0 max-h-0 overflow-hidden'}`}>
            <div className="space-y-2">
              {message.stream_logs.map((log, index) => (
                <div key={`log_${log.timestamp}_${index}`} className="text-xs text-gray-600 dark:text-gray-400 p-2 bg-gray-50 dark:bg-gray-800 rounded border">
                  <div className="font-mono">{log.type}: {log.content}</div>
                  <div className="text-gray-400 text-xs mt-1">{log.timestamp}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
