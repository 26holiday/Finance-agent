import { useState } from 'react';
import { ChevronDown, ChevronRight, Database, Search, Calendar, FileText, Settings, Circle, CheckCircle, AlertCircle, Loader2, Activity, Play, Square, AlertTriangle, Users, Zap } from 'lucide-react';

interface BaseEvent {
  timestamp: string;
}

interface ToolInfoEvent extends BaseEvent {
  type: 'tool_info';
  agent: string;
  tool_name: string;
  input: any;
  output: string;
}

interface LogEvent extends BaseEvent {
  type: 'agent_start' | 'agent_complete' | 'parallel_start' | 'tool_start' | 'tool_complete' | 'error' | 'agent_error';
  agent: string;
  content: string;
  agents?: string[];
  tool?: string;
}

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
        return <CheckCircle className="h-3 w-3 text-gray-900 dark:text-gray-100" />;
      case 'error':
        return <AlertCircle className="h-3 w-3 text-gray-600 dark:text-gray-400" />;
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
  <div className="px-4 py-3 space-y-3">
    {children}
  </div>
);

const AIToolParameters = ({ parameters }: { parameters: Record<string, unknown> }) => (
  <div className="space-y-2">
    <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
      Parameters
    </div>
    <div className="bg-gray-50 dark:bg-gray-800 rounded-md p-3 space-y-2">
      {Object.entries(parameters).map(([key, value]) => (
        <div key={key} className="flex flex-col gap-1">
          <div className="text-xs font-medium text-gray-600 dark:text-gray-400">
            {key}
          </div>
          <div className="text-sm text-gray-900 dark:text-gray-100 font-mono bg-white dark:bg-gray-900 rounded px-2 py-1 border border-gray-200 dark:border-gray-700">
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
    <div className="bg-gray-50 dark:bg-gray-800 rounded-md p-3">
      <div className="text-sm text-gray-900 dark:text-gray-100">
        {result}
      </div>
    </div>
  </div>
);

// Enhanced Log Display Component
const LogDisplay = ({ logs, isLoading }: { logs: LogEvent[]; isLoading?: boolean }) => {
  const getLogIcon = (logType: string) => {
    switch (logType) {
      case 'agent_start':
        return <Play className="h-3 w-3 text-gray-600 dark:text-gray-400" />;
      case 'agent_complete':
        return <CheckCircle className="h-3 w-3 text-gray-900 dark:text-gray-100" />;
      case 'parallel_start':
        return <Users className="h-3 w-3 text-gray-600 dark:text-gray-400" />;
      case 'tool_start':
        return <Zap className="h-3 w-3 text-gray-600 dark:text-gray-400" />;
      case 'tool_complete':
        return <Square className="h-3 w-3 text-gray-900 dark:text-gray-100" />;
      case 'error':
      case 'agent_error':
        return <AlertTriangle className="h-3 w-3 text-gray-600 dark:text-gray-400" />;
      default:
        return <Activity className="h-3 w-3 text-gray-600 dark:text-gray-400" />;
    }
  };

  const getStepStatus = (index: number, logType: string) => {
    if (logType.includes('error')) return 'error';
    if (logType.includes('complete')) return 'completed';
    if (index === logs.length - 1 && isLoading) return 'active';
    if (index < logs.length - 1) return 'completed';
    return 'pending';
  };

  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4 space-y-3">
      <div className="relative">
        {/* Progress Line */}
        <div className="absolute left-4 top-0 bottom-0 w-px bg-gray-200 dark:bg-gray-700"></div>
        
        {/* Animated Progress Line */}
        <div 
          className="absolute left-4 top-0 w-px bg-gray-900 dark:bg-gray-100 transition-all duration-500 ease-out"
          style={{ 
            height: `${Math.min(100, (logs.length / Math.max(logs.length, 1)) * 100)}%`,
            animation: isLoading ? 'progress-pulse 2s ease-in-out infinite' : 'none'
          }}
        ></div>

        {/* Log Steps */}
        <div className="space-y-3">
          {logs.map((log, index) => {
            const status = getStepStatus(index, log.type);
            return (
              <div key={`${log.type}_${index}`} className="flex items-start gap-3 relative">
                {/* Step Indicator */}
                <div className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 ${
                  status === 'completed' 
                    ? 'bg-gray-900 dark:bg-gray-100' 
                    : status === 'active'
                    ? 'bg-gray-600 dark:bg-gray-400 animate-pulse'
                    : status === 'error'
                    ? 'bg-gray-600 dark:bg-gray-400'
                    : 'bg-gray-200 dark:bg-gray-700'
                }`}>
                  <div className={`${
                    status === 'completed' || status === 'active'
                      ? 'text-white dark:text-gray-900'
                      : 'text-gray-600 dark:text-gray-400'
                  }`}>
                    {getLogIcon(log.type)}
                  </div>
                </div>

                {/* Step Content */}
                <div className="flex-1 min-w-0 pt-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-medium text-gray-900 dark:text-gray-100">
                      {log.agent}
                    </span>
                    <span className="text-xs text-gray-400">
                      {log.type.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                    {log.content}
                  </div>
                  {log.tool && (
                    <div className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                      Tool: {log.tool}
                    </div>
                  )}
                </div>

                {/* Timestamp */}
                <div className="text-xs text-gray-400 pt-1">
                  {new Date(log.timestamp).toLocaleTimeString([], { 
                    hour: '2-digit', 
                    minute: '2-digit',
                    second: '2-digit'
                  })}
                </div>
              </div>
            );
          })}

          {/* Loading Step */}
          {isLoading && (
            <div className="flex items-start gap-3 relative animate-fade-in">
              <div className="relative z-10 w-8 h-8 rounded-full bg-gray-600 dark:bg-gray-400 flex items-center justify-center animate-pulse">
                <Loader2 className="h-3 w-3 text-white dark:text-gray-900 animate-spin" />
              </div>
              <div className="flex-1 min-w-0 pt-1">
                <div className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Processing...
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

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
      'query': 'Database Query',
      'repl': 'Database Query', 
      'postgres_query': 'PostgreSQL Query',
      'research_financial_topic': 'Financial Research',
      'web_search': 'Web Search',
      'WebSearchTool': 'Web Search',
      'get_current_date': 'Get Current Date',
      'unknown': 'Database Tool',
      'UnknownTool': 'Database Tool',
      'Unknown Tool': 'Database Tool',
      'Unknown Function': 'Database Function',
      'Generic Tool': 'System Tool'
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
      .replace(/\b\w/g, l => l.toUpperCase())
      .trim() || 'Tool';
  };

  const getAgentDescription = (agent: string): string => {
    const descriptions: Record<string, string> = {
      'DatabaseAgent': 'Financial Database',
      'ResearchAgent': 'Web Research',
      'ResearchAgentGemini': 'AI Research',
      'ReportAgent': 'Report Generation',
      'TriageAgent': 'Query Analysis'
    };
        
    return descriptions[agent] || agent.replace('Agent', '');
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
        .toLowerCase()
        .replace(/\b\w/g, l => l.toUpperCase())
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
      'Tool executed successfully': 'Execution completed',
      'Function executed successfully': 'Query executed successfully',
      'Web search completed successfully': 'Search completed',
      'Web search completed': 'Search completed'
    };
    
    return cleanResults[tool.output] || tool.output;
  };

  const getToolIcon = () => {
    const displayName = getDisplayToolName(tool.tool_name);
    
    if (displayName.includes('Database') || displayName.includes('Query')) return <Database className="h-3 w-3" />;
    if (displayName.includes('Search') || displayName.includes('Research')) return <Search className="h-3 w-3" />;
    if (displayName.includes('Date') || displayName.includes('Time')) return <Calendar className="h-3 w-3" />;
    if (displayName.includes('Report')) return <FileText className="h-3 w-3" />;
    
    return <Settings className="h-3 w-3" />;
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
          description={`${agentDescription} • ${new Date(tool.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
        />
        <AIToolContent>
          {hasInput && Object.keys(cleanParameters).length > 0 && (
            <AIToolParameters parameters={cleanParameters} />
          )}
          
          {formattedResult && (
            <AIToolResult result={formattedResult} />
          )}
          
          {tool.input?.sql && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                SQL Query
              </div>
              <div className="bg-gray-900 dark:bg-gray-950 rounded-md p-3 border border-gray-200 dark:border-gray-700">
                <pre className="text-sm font-mono text-gray-100 overflow-x-auto whitespace-pre-wrap">
                  {tool.input.sql}
                </pre>
              </div>
            </div>
          )}
          
          {tool.input?.query && displayName.includes('Search') && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                Search Query
              </div>
              <div className="bg-gray-50 dark:bg-gray-800 rounded-md p-3">
                <code className="text-sm text-gray-900 dark:text-gray-100">{tool.input.query}</code>
              </div>
            </div>
          )}
        </AIToolContent>
      </AITool>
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
            <LogDisplay logs={message.stream_logs} isLoading={isLoading} />
          </div>
        </div>
      )}
    </div>
  );
};
