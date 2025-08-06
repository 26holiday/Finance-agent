#!/usr/bin/env python3
"""
Test script to verify Langfuse tracing works in streaming mode
"""

import asyncio
import os
from final_agent_copy import StreamingFinanceSystem

async def test_streaming_langfuse():
    """Test that Langfuse tracing works correctly in streaming mode"""
    
    print("🧪 Testing Langfuse tracing in streaming mode...")
    
    # Initialize the streaming system
    streaming_system = StreamingFinanceSystem()
    
    # Test query
    test_query = "Tell me about recent Tesla stock activity"
    session_id = "test_session_123"
    user_id = "test_user"
    
    print(f"📊 Testing query: {test_query}")
    print(f"🆔 Session ID: {session_id}")
    print(f"👤 User ID: {user_id}")
    print(f"🔍 Langfuse client available: {streaming_system.langfuse is not None}")
    
    # Process the query in streaming mode
    events_received = 0
    final_response = None
    
    try:
        async for event in streaming_system.process_query_streamed(
            test_query, session_id, user_id
        ):
            events_received += 1
            event_type = event.get("type", "unknown")
            
            print(f"📨 Event {events_received}: {event_type}")
            
            if event_type == "final_response":
                final_response = event.get("content", "")
                print(f"✅ Final response received (length: {len(final_response)})")
            elif event_type == "error":
                print(f"❌ Error received: {event.get('content', 'Unknown error')}")
            
        print(f"\n📈 Summary:")
        print(f"   Events received: {events_received}")
        print(f"   Final response: {'Yes' if final_response else 'No'}")
        print(f"   Langfuse tracing: {'Enabled' if streaming_system.langfuse else 'Disabled'}")
        
        if final_response:
            print(f"✅ Test completed successfully!")
        else:
            print(f"⚠️ Test completed but no final response received")
            
    except Exception as e:
        print(f"❌ Test failed with error: {e}")
        raise
    
    finally:
        # Cleanup
        await streaming_system.cleanup()

if __name__ == "__main__":
    asyncio.run(test_streaming_langfuse())
