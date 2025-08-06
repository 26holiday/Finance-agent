"""
Web API endpoint to view tool tracker analytics
Add this to your api.py or run separately
"""

from fastapi import FastAPI
from typing import Dict, Any
import json

app = FastAPI(title="Tool Tracker Analytics")

@app.get("/tracker/status")
async def get_tracker_status():
    """Get current tool tracker status"""
    try:
        from backend.final_agent_old import finance_system
        tracker = finance_system.default_tool_tracker
        
        if not tracker:
            return {"error": "No tool tracker available"}
        
        return {
            "active_tools": len(tracker.active_tools),
            "completed_tools": len(tracker.completed_tools),
            "agents_used": tracker.agents,
            "status": "running"
        }
    except Exception as e:
        return {"error": str(e)}

@app.get("/tracker/details")
async def get_tracker_details():
    """Get detailed tool tracker information"""
    try:
        from backend.final_agent_old import finance_system
        tracker = finance_system.default_tool_tracker
        
        if not tracker:
            return {"error": "No tool tracker available"}
        
        completed_tools = []
        for tool in tracker.completed_tools:
            completed_tools.append({
                "id": tool.id,
                "tool_name": tool.tool_name,
                "execution_time_ms": tool.execution_time_ms,
                "status": tool.status,
                "websites_visited": [
                    {
                        "url": site.url,
                        "title": site.title,
                        "content_length": site.content_length,
                        "timestamp": site.timestamp
                    } for site in tool.websites_visited
                ],
                "sql_queries": [
                    {
                        "query": query.query,
                        "execution_time_ms": query.execution_time_ms,
                        "rows_returned": query.rows_returned,
                        "timestamp": query.timestamp
                    } for query in tool.sql_queries
                ]
            })
        
        return {
            "agents_used": tracker.agents,
            "completed_tools": completed_tools,
            "active_tools": list(tracker.active_tools.keys()),
            "total_tools": len(tracker.completed_tools)
        }
    except Exception as e:
        return {"error": str(e)}

@app.post("/tracker/reset")
async def reset_tracker():
    """Reset the tool tracker"""
    try:
        from backend.final_agent_old import finance_system
        tracker = finance_system.default_tool_tracker
        
        if tracker:
            tracker.active_tools.clear()
            tracker.completed_tools.clear()
            tracker.agents.clear()
            return {"message": "Tool tracker reset successfully"}
        else:
            return {"error": "No tool tracker available"}
    except Exception as e:
        return {"error": str(e)}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
