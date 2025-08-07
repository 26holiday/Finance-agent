// In src/lib/types.ts

export interface BaseEvent {
  timestamp: string;
}

export interface AgentStartEvent extends BaseEvent { type: 'agent_start'; agent: string; content: string; }
export interface AgentCompleteEvent extends BaseEvent { type: 'agent_complete'; agent: string; content: string; final_output?: string; }
export interface ParallelStartEvent extends BaseEvent { type: 'parallel_start'; agents: string[]; content: string; agent?: string; }
export interface ToolStartEvent extends BaseEvent { type: 'tool_start'; agent: string; tool: string; content: string; }
export interface ToolCompleteEvent extends BaseEvent { type: 'tool_complete'; agent: string; content: string; }
export interface ErrorEvent extends BaseEvent { type: 'error' | 'agent_error'; content: string; agent?: string; }
export interface ContentDeltaEvent extends BaseEvent { type: 'content_delta'; agent: string; delta: string; }
export interface FinalResponseEvent extends BaseEvent { type: 'final_response'; agent?: string; content: string; }
export interface ToolInfoEvent extends BaseEvent {
  type: 'tool_info';
  agent: string;
  tool_name: string;
  input: any;
  output: string;
}
export interface SessionCreatedEvent extends BaseEvent { type: 'session_created'; session_id: string; }
export interface StreamCompleteEvent extends BaseEvent { type: 'stream_complete'; content: string; }

export type StreamEvent =
  | AgentStartEvent
  | AgentCompleteEvent
  | ParallelStartEvent
  | ToolStartEvent
  | ToolCompleteEvent
  | ErrorEvent
  | ContentDeltaEvent
  | FinalResponseEvent
  | ToolInfoEvent
  | SessionCreatedEvent
  | StreamCompleteEvent;

// LogEvent is a subset of StreamEvent used for the "Processing Steps" display
export type LogEvent = 
  | AgentStartEvent 
  | AgentCompleteEvent 
  | ParallelStartEvent // <-- The missing type is now included
  | ToolStartEvent 
  | ToolCompleteEvent 
  | ErrorEvent;

export interface AgentStream {
  id: string;
  content: string;
  status: 'idle' | 'running' | 'completed' | 'error';
  tools: ToolInfoEvent[];
  startTime?: string;
  endTime?: string;
  logs: LogEvent[];
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  stream_logs?: LogEvent[];
  completed_tools?: ToolInfoEvent[];
  agent_streams?: Record<string, AgentStream>;
  is_parallel?: boolean;
}