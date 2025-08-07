"""
Simplified FastAPI web server for the Finance Agent System.
Provides simple JSON responses with tool usage tracking.
"""

print("🌐 [API-MODULE] Loading FastAPI server...")

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from typing import Optional, List, Dict, Any
import uuid
import json
from datetime import datetime
from fastapi.responses import StreamingResponse
# In api.py
from contextlib import asynccontextmanager
# ... other imports
from fastapi import FastAPI, HTTPException, Request
# ...

print("📦 [API-IMPORT] FastAPI and dependencies loaded")

from final_agent_copy import FinanceSystem, FinanceContext, finance_system, streaming_finance_system
from schemas import WebsiteVisit, SQLQuery, ToolCall, AgentStep, ChatRequest, ChatResponse, SessionInfo
from utils import ToolCallTracker

print("📦 [API-IMPORT] Finance system modules loaded")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # --- Code to run on startup ---
    print("🚀 [API-LIFESPAN] Initializing Finance Systems...")
    await finance_system.initialize()
    await streaming_finance_system.initialize()
    print("✅ [API-LIFESPAN] Systems initialized.")
    
    yield # The application runs while the lifespan manager is in this yield state
    
    # --- Code to run on shutdown ---
    print("🗑️ [API-LIFESPAN] Cleaning up resources...")
    # The streaming_finance_system shares resources, so only one cleanup is needed.
    await finance_system.cleanup()
    print("✅ [API-LIFESPAN] Cleanup complete.")

# ...

app = FastAPI(
    title="Finance Agent System API",
    description="AI-powered financial analysis system with tool usage tracking",
    version="3.0.0",
    lifespan=lifespan,  # Use the async context manager for lifespan management
)


print("🌐 [API-INIT] FastAPI application created")

# Add CORS middleware for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure appropriately for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

print("🌐 [API-INIT] CORS middleware configured")


# In-memory session storage (use Redis in production)
active_sessions: Dict[str, SessionInfo] = {}
# Removed session_messages - using SQLiteSession from FinanceSystem for persistence

async def process_agent_query(query: str, session_id: str) -> ChatResponse:
    """Process agent query and return complete response with tool tracking"""
    
    print(f"\n🌐 [API-PROCESS] Starting query processing")
    print(f"📝 [API-QUERY] '{query[:100]}{'...' if len(query) > 100 else ''}'")
    print(f"🆔 [API-SESSION] Session ID: {session_id}")
    
    start_time = datetime.now()
    tool_tracker = ToolCallTracker()
    print(f"📊 [API-TRACKING] Tool tracker initialized")
    
    try:
        # Use the shared finance_system instance
        print(f"🤖 [API-SYSTEM] Using shared finance_system instance")
        
        # Process the query
        print(f"🚀 [API-EXEC] Calling process_query_with_tracking...")
        result = await finance_system.process_query_with_tracking(
            query=query,
            session_id=session_id,
            user_id="web_user",
            tool_tracker=tool_tracker
        )
        
        print(f"✅ [API-EXEC] Query processing completed")
        print(f"📊 [API-TOOLS] Tools used: {len(tool_tracker.completed_tools)}")
        
        # Extract the final output, handle exceptions gracefully
        if hasattr(result, 'final_output'):
            content = result.final_output
            print(f"📤 [API-OUTPUT] Using result.final_output")
        elif isinstance(result, Exception):
            content = f"Error: {str(result)}"
            print(f"📤 [API-OUTPUT] Exception encountered: {content}")
        else:
            content = str(result)
            print(f"📤 [API-OUTPUT] Using string conversion of result")
        
        print(f"📄 [API-CONTENT] Response length: {len(content)} characters")
        
        # Calculate execution time
        execution_time = int((datetime.now() - start_time).total_seconds() * 1000)
        print(f"⏱️ [API-TIMING] Total execution time: {execution_time}ms")
        
        # Return complete response
        response = ChatResponse(
            response=content,
            session_id=session_id,
            timestamp=datetime.now().isoformat(),
            tools_used=tool_tracker.completed_tools,
            execution_time_ms=execution_time
        )
        
        print(f"✅ [API-SUCCESS] ChatResponse created successfully")
        return response
        
    except Exception as e:
        execution_time = int((datetime.now() - start_time).total_seconds() * 1000)
        print(f"❌ [API-ERROR] Processing failed after {execution_time}ms: {str(e)}")
        print(f"🔍 [API-ERROR] Exception type: {type(e).__name__}")
        
        return ChatResponse(
            response=f"Error processing query: {str(e)}",
            session_id=session_id,
            timestamp=datetime.now().isoformat(),
            tools_used=tool_tracker.completed_tools,
            execution_time_ms=execution_time
        )

@app.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    """Process chat request and return complete response"""
    session_id = None
    
    try:
        # Generate session ID if not provided
        session_id = request.session_id or f"session_{uuid.uuid4().hex[:8]}"
        print(f"🆔 [API-SESSION] Using session ID: {session_id}")
        
        # Thread-safe session creation/update
        current_time = datetime.now().isoformat()
        if session_id not in active_sessions:
            print(f"🆕 [API-SESSION] Creating new session: {session_id}")
            active_sessions[session_id] = SessionInfo(
                session_id=session_id,
                user_id=request.user_id,
                title="Chat Session",
                created_at=current_time,
                updated_at=current_time,
                last_activity=current_time,
                message_count=0,
                total_tool_calls=0,
                agent_steps=[]
            )
        else:
            print(f"🔄 [API-SESSION] Using existing session: {session_id}")
        
        # Update session info
        session_info = active_sessions[session_id]
        session_info.last_activity = current_time
        session_info.updated_at = current_time
        session_info.message_count += 1
        print(f"📊 [API-SESSION] Message count: {session_info.message_count}")
        
        # Process query (SQLiteSession handles message storage)
        print(f"🚀 [API-PROCESSING] Starting query processing...")
        response = await process_agent_query(request.query, session_id)
        print(f"✅ [API-PROCESSING] Query processing completed")
        
        # Update session tool count
        session_info.total_tool_calls += len(response.tools_used)
        print(f"📊 [API-SESSION] Total tool calls: {session_info.total_tool_calls}")
        
        print(f"🌐 [API-SUCCESS] Returning response to client")

        print(f"📄 [API-RESPONSE] Response content: {response}")
        return response
    
    except Exception as e:
        print(f"❌ [API-ERROR] Chat error for session {session_id}: {str(e)}")
        print(f"🔍 [API-ERROR] Exception type: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")
    

@app.post("/chat/stream")
async def stream_finance_query(request: ChatRequest):
    """
    Stream finance query processing with real-time updates using Server-Sent Events.
    """
    session_id = request.session_id or f"session_{uuid.uuid4().hex[:8]}"
    
    print(f"🆔 [API-SESSION] Using session ID: {session_id}")
    
    # Thread-safe session creation/update
    current_time = datetime.now().isoformat()
    if session_id not in active_sessions:
        print(f"🆕 [API-SESSION] Creating new session: {session_id}")
        active_sessions[session_id] = SessionInfo(
            session_id=session_id,
            user_id=request.user_id,
            title="Chat Session",
            created_at=current_time,
            updated_at=current_time,
            last_activity=current_time,
            message_count=0,
            total_tool_calls=0,
            agent_steps=[]
        )
    else:
        print(f"🔄 [API-SESSION] Using existing session: {session_id}")
        
    # Update session info
    session_info = active_sessions[session_id]
    session_info.last_activity = current_time
    session_info.updated_at = current_time
    session_info.message_count += 1
    print(f"📊 [API-SESSION] Message count: {session_info.message_count}")
    
    if not request.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty")
    
        
    # Process query (SQLiteSession handles message storage)
    print(f"🚀 [API-PROCESSING] Starting query processing...")
    
    async def generate_stream():
        
        # --- SEND THE SESSION ID AS THE FIRST EVENT ---
        session_event = {
            "type": "session_created",
            "session_id": session_id,
            "timestamp": datetime.now().isoformat()
        }
        yield f"data: {json.dumps(session_event)}\n\n"
        # ----------------------------------------------------
        
        try:
            # Use the new streaming system and method
            async for event in streaming_finance_system.process_query_streamed(
                query=request.query,
                session_id=session_id,
                user_id=request.user_id
            ):
                # Format as a Server-Sent Event
                yield f"data: {json.dumps(event)}\n\n"
                
        except Exception as e:
            error_event = {
                "type": "error",
                "content": f"Fatal stream error: {str(e)}",
                "timestamp": datetime.now().isoformat(),
                "error_type": type(e).__name__
            }
            yield f"data: {json.dumps(error_event)}\n\n"
        
        # Send a final event to signal the end of the stream
        completion_event = {
            "type": "stream_complete",
            "content": "Stream finished.",
            "timestamp": datetime.now().isoformat()
        }
        yield f"data: {json.dumps(completion_event)}\n\n"
    
    return StreamingResponse(
        generate_stream(),
        media_type="text/event-stream", # Standard media type for SSE
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no", # Important for some reverse proxies like NGINX
        }
    )


@app.post("/sessions")
async def create_session(request: Request):
    """Create a new session."""
    try:
        body = await request.json()
        session_id = body.get('session_id') or str(uuid.uuid4())
        user_id = body.get('user_id', 'web_user')
        title = body.get('title', 'New Chat')
        
        current_time = datetime.now().isoformat()
        
        # Create session info
        session_info = SessionInfo(
            session_id=session_id,
            user_id=user_id,
            title=title,
            created_at=current_time,
            updated_at=current_time,
            last_activity=current_time,
            message_count=0,
            total_tool_calls=0,
            agent_steps=[]
        )
        
        # Store session
        active_sessions[session_id] = session_info
        
        return {
            "session_id": session_id,
            "user_id": user_id,
            "title": title,
            "created_at": session_info.created_at,
            "status": "created"
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/sessions", response_model=List[SessionInfo])
async def get_all_sessions():
    """Get all active sessions."""
    return list(active_sessions.values())

@app.get("/sessions/{session_id}", response_model=SessionInfo)
async def get_session_info(session_id: str):
    """Get detailed session information."""
    if session_id not in active_sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    return active_sessions[session_id]

@app.get("/sessions/{session_id}/messages")
async def get_session_messages(session_id: str):
    """Get conversation history for a session."""
    try:
        # Use finance_system to get messages from SQLiteSession
        if session_id in finance_system.sessions:
            session_manager = finance_system.sessions[session_id]
            messages = await session_manager.get_items()
            return {"session_id": session_id, "messages": messages}
        else:
            return {"session_id": session_id, "messages": []}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/sessions/{session_id}/clear")
async def clear_session(session_id: str):
    """Clear conversation history for a session."""
    try:
        await finance_system.clear_session(session_id)
        
        # Clear local session info
        if session_id in active_sessions:
            active_sessions[session_id].message_count = 0
            active_sessions[session_id].total_tool_calls = 0
            
        return {"message": f"Session {session_id} cleared successfully"}
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/sessions/{session_id}")
async def delete_session(session_id: str):
    """Delete a session completely."""
    try:
        # Clear from local storage
        if session_id in active_sessions:
            del active_sessions[session_id]
            
        await finance_system.clear_session(session_id)
        
        return {"message": f"Session {session_id} deleted successfully"}
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy", 
        "timestamp": datetime.now().isoformat(),
        "active_sessions": len(active_sessions)
    }

@app.get("/")
async def root():
    """Root endpoint with system information."""
    return {
        "name": "Finance Agent System",
        "version": "3.0.0",
        "description": "AI-powered financial analysis with tool usage tracking",
        "features": [
            "Multi-agent orchestration",
            "Tool call tracking",
            "Session management",
            "Comprehensive execution analytics"
        ],
        "endpoints": {
            "POST /chat": "Process chat requests and return complete response with tools used",
            "POST /chat/stream": "Stream chat responses with real-time updates",
            "POST /sessions": "Create a new session",
            "GET /sessions": "List all active sessions",
            "GET /sessions/{id}": "Get session details",
            "GET /sessions/{id}/messages": "Get conversation history",
            "POST /sessions/{id}/clear": "Clear session history",
            "DELETE /sessions/{id}": "Delete session",
            "GET /health": "Health check",
            "GET /docs": "API documentation"
        }
    }

if __name__ == "__main__":
    print("\n🌐 [API-STARTUP] Starting FastAPI server...")
    print("🌐 [API-STARTUP] Finance Agent System API v3.0.0")
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001, log_level="info")

print("✅ [API-MODULE] FastAPI module loaded successfully")