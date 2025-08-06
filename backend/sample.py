import asyncio
import sqlite3
from datetime import datetime
from typing import List, Dict, Any

from agents import Agent, Runner, function_tool, SQLiteSession
import dotenv

# Load environment variables from .env file
dotenv.load_dotenv()

@function_tool
async def get_current_time(format: str = "%Y-%m-%d %H:%M:%S") -> str:
    """
    Returns the current date and time, optionally in a specified format.
    
    Args:
        format (str): The format string for the date and time, 
                      e.g., '%Y-%m-%d' for date only.
    """
    print("\n[TOOL CALLED]: get_current_time()")
    return datetime.now().strftime(format)

# --- 2. Create a Sample Agent ---
# This agent is instructed to be a helpful assistant and knows about the tool.

conversational_agent = Agent(
    name="HelpfulAssistant",
    instructions="""
    You are a friendly and helpful assistant.
    If the user asks for the current time or date, you MUST use the `get_current_time` tool.
    Do not make up the time or date. Always use the tool for accuracy.
    For all other questions, answer based on your general knowledge.
    """,
    tools=[get_current_time],
    model="gpt-4.1-mini",  # Use your preferred model
)

# --- 3. Main Conversation Loop ---

async def main():
    """
    Main function to run the conversation loop.
    """
    print("--- Simple Agent with SQLite History ---")
    print("Type 'exit' to end the conversation.")
    print("Try asking 'what time is it?' to test the tool.\n")

    # Hardcode the session to a local SQLite database file
    session_id = "my-test-session3"
    db_path = "conversation_log.db"
    session = SQLiteSession(session_id, db_path)

    # The Runner executes the agent
    runner = Runner()

    turn_count = 1
    while True:
        # Get user input
        user_input = input(f"Turn {turn_count} | You: ").strip()

        if user_input.lower() in ["exit", "quit"]:
            print("\nExiting conversation. Goodbye!")
            break
        
        if not user_input:
            continue

        # Run the agent with the user's input and the persistent session
        print("\n[AGENT IS THINKING...]")
        result = await runner.run(
            conversational_agent,
            user_input,
            session=session
        )
        
        session.add_items({
            "role": "assistant",
            "content": result.final_output,
        })

        # Print the agent's final response
        print(f"\nAssistant: {result.final_output}")

        # --- Print Full Chat History ---
        print("\n" + "="*20 + " [CURRENT CHAT HISTORY] " + "="*20)
        
        # The session object now contains the full history
        history: List[Dict[str, Any]] = await session.get_items()
        
        if not history:
            print("No history yet.")
        else:
            for item in history:
                role = item.get("role", "unknown")
                content = item.get("content", "")
                print(f"[{role.upper()}]: {content}")

        print("="*66 + "\n")
        turn_count += 1

# --- 4. Run the script ---

if __name__ == "__main__":
    # Ensure you have an OPENAI_API_KEY environment variable set
    # For example: export OPENAI_API_KEY='sk-...'
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nConversation interrupted by user. Goodbye!")

