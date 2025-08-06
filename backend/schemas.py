from pydantic import BaseModel
from typing import Optional, List, Dict, Any

class WebsiteVisit(BaseModel):
    url: str
    title: Optional[str] = None
    content_length: Optional[int] = None
    timestamp: str

class SQLQuery(BaseModel):
    query: str
    execution_time_ms: Optional[int] = None
    rows_returned: Optional[int] = None
    timestamp: str

class ToolCall(BaseModel):
    id: str
    tool_name: str
    parameters: Dict[str, Any]
    timestamp: str
    status: str  # "pending", "running", "completed", "failed"
    result: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    execution_time_ms: Optional[int] = None
    # Enhanced tracking fields
    websites_visited: List[WebsiteVisit] = []
    sql_queries: List[SQLQuery] = []

class AgentStep(BaseModel):
    agent_name: str
    timestamp: str
    tool_calls: List[ToolCall]
    reasoning: Optional[str] = None
    handoff_to: Optional[str] = None

class ChatRequest(BaseModel):
    query: str
    session_id: Optional[str] = None
    user_id: Optional[str] = None

class ChatResponse(BaseModel):
    response: str
    session_id: str
    timestamp: str
    tools_used: List[ToolCall] = []
    execution_time_ms: int = 0

class SessionInfo(BaseModel):
    session_id: str
    user_id: Optional[str] = None
    title: Optional[str] = None
    created_at: str
    updated_at: str
    last_activity: str
    message_count: int
    total_tool_calls: int
    agent_steps: List[AgentStep] = []

class ResponseOutputToolCall(BaseModel):
    id: str
    type: str
    name: str
    input: str

class TriageResponse(BaseModel):
    is_finance_related: bool
    complete_message_with_relevant_history: str

class ResearchRequest(BaseModel):
    query: str

class SQLQueryRequest(BaseModel):
    query: str

class SQLQueryResponse(BaseModel):
    success: bool
    data: Optional[List[Dict[str, Any]]] = None
    error: Optional[str] = None
