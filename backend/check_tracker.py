#!/usr/bin/env python3
"""
Simple script to test and view tool tracker functionality
"""

import asyncio
import sys
from backend.final_agent_old import finance_system

async def test_tracker():
    """Test the tool tracker with a simple query"""
    
    print("🔍 Testing Tool Tracker...")
    print("=" * 50)
    
    # Initialize the system
    await finance_system.initialize()
    
    # Test query
    test_query = "Show me recent trades by Nancy Pelosi"
    session_id = "tracker_test_session"
    
    print(f"📝 Query: {test_query}")
    print(f"🆔 Session: {session_id}")
    print("\n🚀 Starting query processing...\n")
    
    try:
        # Process with tracking - create a simple tracker for testing
        class SimpleTracker:
            def __init__(self):
                self.active_tools = {}
                self.completed_tools = []
                self.agents = []
                self.handoffs = []
                self.sql_queries = []
                self.website_visits = []
            
            def add_handoff(self, from_agent: str, to_agent: str, reasoning: str = ""):
                print(f"🔀 [HANDOFF] {from_agent} → {to_agent}: {reasoning}")
                self.handoffs.append((from_agent, to_agent, reasoning))
                if to_agent not in self.agents:
                    self.agents.append(to_agent)
            
            def add_tool_call(self, agent: str, tool_call):
                print(f"🛠️ [TOOL] {agent} called {tool_call.tool_name}")
                self.active_tools[tool_call.id] = tool_call
            
            def add_website_visit(self, tool_id: str, url: str, title: str = None):
                print(f"🌐 [WEB] Visited: {url[:50]}...")
                if title:
                    print(f"    � Title: {title[:50]}...")
                self.website_visits.append((tool_id, url, title))
            
            def add_sql_query(self, tool_id: str, query: str, execution_time_ms: int = None, rows_returned: int = None):
                print(f"🗄️ [SQL] Query: {query[:50]}...")
                if execution_time_ms is not None:
                    print(f"    ⏱️ Time: {execution_time_ms}ms")
                if rows_returned is not None:
                    print(f"    📊 Rows: {rows_returned}")
                self.sql_queries.append((tool_id, query, execution_time_ms, rows_returned))
        
        test_tracker = SimpleTracker()
        
        result = await finance_system.process_query_with_tracking(
            query=test_query,
            session_id=session_id,
            user_id="tracker_test_user",
            tool_tracker=test_tracker
        )
        
        print("\n" + "=" * 50)
        print("📊 TOOL TRACKER SUMMARY")
        print("=" * 50)
        
        print(f"🤖 Agents used: {len(test_tracker.agents)}")
        for agent in test_tracker.agents:
            print(f"   - {agent}")
        
        print(f"\n� Handoffs: {len(test_tracker.handoffs)}")
        for from_agent, to_agent, reasoning in test_tracker.handoffs:
            print(f"   {from_agent} → {to_agent}: {reasoning}")
        
        print(f"\n🗄️ SQL Queries: {len(test_tracker.sql_queries)}")
        for tool_id, query, exec_time, rows in test_tracker.sql_queries:
            print(f"   Query: {query[:50]}...")
            if exec_time: print(f"   Time: {exec_time}ms, Rows: {rows}")
        
        print(f"\n🌐 Website Visits: {len(test_tracker.website_visits)}")
        for tool_id, url, title in test_tracker.website_visits:
            print(f"   {url[:50]}...")
            if title: print(f"   Title: {title[:50]}...")
        
        print(f"\n📤 Final Result:\n{result}")
        
    except Exception as e:
        print(f"❌ Error: {e}")
        import traceback
        traceback.print_exc()
    
    finally:
        await finance_system.cleanup()

if __name__ == "__main__":
    asyncio.run(test_tracker())
