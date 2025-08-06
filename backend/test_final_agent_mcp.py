#!/usr/bin/env python3
"""
Test MCP PostgreSQL integration for final_agent.py
"""

import asyncio
import os
import sys
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from backend.final_agent_old import get_mcp_server, finance_system, cleanup_mcp_server
import config

async def test_mcp_integration():
    """Test MCP PostgreSQL integration"""
    print("Testing MCP PostgreSQL integration for final_agent...")
    
    try:
        # Test MCP server initialization
        mcp_instance = await get_mcp_server()
        print("✅ MCP server initialized successfully!")
        
        # List available tools
        tools = await mcp_instance.list_tools()
        print(f"📋 Available MCP tools: {len(tools)}")
        for tool in tools:
            print(f"  - {tool.name}: {tool.description}")
        
        # Test basic query processing
        print("\n🔄 Testing query processing...")
        session_id = "test_session_123"
        result = await finance_system.process_query(
            "What are Nancy Pelosi's recent stock trades?", 
            session_id, 
            "test_user"
        )
        
        print(f"📊 Query result length: {len(result)} characters")
        print(f"📊 Query result preview: {result[:200]}...")
        
        print("\n🎉 MCP integration test completed successfully!")
        
    except Exception as e:
        print(f"❌ MCP integration test failed: {e}")
        import traceback
        traceback.print_exc()
        return False
    finally:
        # Clean up MCP connection
        try:
            await cleanup_mcp_server()
            print("🧹 MCP server cleaned up successfully!")
        except Exception as e:
            print(f"⚠️ Warning during cleanup: {e}")
    
    return True

if __name__ == "__main__":
    success = asyncio.run(test_mcp_integration())
    if success:
        print("\n✅ All tests passed!")
    else:
        print("\n❌ Tests failed!")
        sys.exit(1)
