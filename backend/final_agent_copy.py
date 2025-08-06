import asyncio
import os
import uuid
from typing import Dict, Any, List, Optional, AsyncGenerator
from dataclasses import dataclass
from pydantic import BaseModel
from datetime import datetime
import contextvars
import json
import sqlite3
from dotenv import load_dotenv
import nest_asyncio
import logfire
from langfuse import get_client
from agents import Agent, Runner, function_tool, SQLiteSession, handoff, WebSearchTool
from agents.extensions import handoff_filters
from agents.handoffs import HandoffInputData
from agents.items import ModelResponse, ResponseOutputMessage, ResponseOutputText
from agents.mcp import MCPServerStdio
from agents.extensions.handoff_prompt import RECOMMENDED_PROMPT_PREFIX
from schemas import TriageResponse, ResearchRequest, SQLQueryRequest, SQLQueryResponse, ResponseOutputToolCall, ToolCall
import config
from web_research import WebResearcher
from gemini_model import GeminiModel


current_context: contextvars.ContextVar[Optional['FinanceContext']] = contextvars.ContextVar('current_context', default=None)

# Load environment variables
load_dotenv()

web_researcher = WebResearcher()

mcp_server = None
use_mcp = True  # Flag to control whether to use MCP or direct DB

@function_tool
async def get_current_date() -> str:
    """
    Get the current date in ISO format.
    """
    return datetime.now().isoformat()

# Overwrite the current context with a new FinanceContext
@dataclass
class FinanceContext:
    session_id: str
    user_id: str = "user_default"
    conversation_count: int = 0
    tool_tracker: Optional[Any] = None

@function_tool
async def research_financial_topic(research_request: ResearchRequest) -> Dict[str, Any]:
    # Track research activity
    context = current_context.get()
    tool_call_id = generate_tool_call_id()
    
    try:
        results = await web_researcher.search_financial_news(
            query=research_request.query,
            max_results=3
        )
        
        # Track website visits if results contain URLs
        if context and context.tool_tracker and hasattr(context.tool_tracker, 'add_website_visit'):
            if isinstance(results, list):
                for result in results:
                    if isinstance(result, dict) and 'url' in result:
                        context.tool_tracker.add_website_visit(
                            tool_call_id,
                            result.get('url', ''),
                            result.get('title', 'Financial News Article')
                        )
        
        return {"success": True, "data": results}
    except Exception as e:
        return {"success": False, "error": str(e)} 


def generate_tool_call_id() -> str:
    """Generate a tool call ID for internal tracking."""
    return f"tool_{uuid.uuid4().hex[:20]}"

def set_mcp_enabled(enabled: bool):
    """Enable or disable MCP usage."""
    global use_mcp, mcp_server
    use_mcp = enabled
    if not enabled and mcp_server:
        asyncio.create_task(cleanup_mcp_server())

async def get_mcp_server():
    """Get or initialize the MCP server instance with fallback to direct DB."""
    global mcp_server, use_mcp
    
    if not use_mcp:
        return None
        
    if mcp_server is None:
        max_retries = 2
        for attempt in range(max_retries):
            try:
                os.environ["OPENAI_API_KEY"] = config.OPENAI_API_KEY
                supabase_url = config.SUPABASE_URL
                
                mcp_server = MCPServerStdio(
                    params={
                        "command": "npx",
                        "args": ["-y", "@modelcontextprotocol/server-postgres", supabase_url],
                    },
                    cache_tools_list=True,
                )
                
                await asyncio.wait_for(mcp_server.__aenter__(), timeout=30.0)
                return mcp_server
                
            except (asyncio.TimeoutError, Exception) as e:
                if mcp_server is not None:
                    try:
                        await mcp_server.__aexit__(None, None, None)
                    except:
                        pass
                    mcp_server = None
                if attempt == max_retries - 1:
                    use_mcp = False
                    return None
                else:
                    await asyncio.sleep(2)
    return mcp_server

async def cleanup_mcp_server():
    """Cleanup the MCP server connection."""
    global mcp_server
    if mcp_server is not None:
        try:
            await mcp_server.__aexit__(None, None, None)
        except Exception as e:
            pass
        finally:
            mcp_server = None

async def check_mcp_tools(mcp_instance):
    """Check if MCP tools are available and working."""
    if not mcp_instance:
        return False
    
    try:
        tools = getattr(mcp_instance, 'list_tools', None)
        if tools:
            tool_list = await tools()
            return len(tool_list) > 0
    except Exception as e:
        return False
    
    return True

async def get_database_agent():
    """Get database agent with MCP server or direct database access."""
    mcp_instance = await get_mcp_server()
    
    # Verify MCP tools are working
    if mcp_instance and await check_mcp_tools(mcp_instance):
        print("✅ MCP tools are available.")
        # Use MCP server
        return Agent[FinanceContext](
            name="DatabaseAgent",
            instructions="""
            # Political Trading Financial Analyst Assistant

**RETRY IF A QUERY FAILS**
You are a SQL Master who can write the most complex SQL queries to extract financial data from political trading databases.

## Database Schema & Data Sources

You have access to comprehensive political trading data from two main sources:

### Data Source 1: app_relevant_data View
*Coverage*: Current and former senators (2011-2025)
*Key Fields*:
- politician_id: UUID (unique politician identifier)
- politician_name: VARCHAR (e.g., "A. Mitchell Mcconnell, Jr.", "David H Mccormick")
- chamber: VARCHAR ("Senator", "Former Senator")
- report_type: VARCHAR (e.g., "Periodic Transaction Report for 04/24/2025")
- filed_date: DATE (when report was filed)
- transaction_date: DATE (when transaction occurred)
- owner: VARCHAR ("Self", "Joint", "Spouse", "Child")
- ticker: VARCHAR (stock ticker symbol - may be "--" for some assets)
- asset_name: VARCHAR (full asset/company name)
- asset_type: VARCHAR ("Stock", "Municipal Security", "Other Securities", "Stock Option", "Corporate Bond", "Commodities/Futures Contract", "Non-Public Stock", "Cryptocurrency")
- transaction_type: VARCHAR ("Purchase", "Sale (Full)", "Sale (Partial)", "Exchange")
- starting_amount: NUMERIC (lower bound of transaction value)
- ending_amount: NUMERIC (upper bound of transaction value)

### Data Source 2: v_financial_summary_enhanced View  
*Coverage*: Representatives and former members (2012-2025)
*Key Fields*:
- politician_name: VARCHAR (e.g., "Abigail Spanberger", "Adam B. Schiff")
- politician_status: VARCHAR ("Member", "Former Member", "Unknown")
- state: VARCHAR (state abbreviation)
- district: VARCHAR (district identifier)
- chamber: VARCHAR ("House", "Former House")
- filing_type: VARCHAR ("PTR Original" for most records)
- filing_year: VARCHAR (year of filing)
- filed_date: TIMESTAMP (when filed)
- filer_name: VARCHAR (name on the filing)
- transaction_date: DATE (when transaction occurred)
- notification_date: DATE (when notification was made)
- owner: VARCHAR ("Self", "Joint", "Spouse", "Dependent Child")
- ticker: VARCHAR (stock ticker - may be empty string for some assets)
- asset_name: VARCHAR (asset name - all lowercase, e.g., "microsoft corporation")
- asset_type: VARCHAR ("Stock", "Municipal Security", "Other Securities", etc.)
- transaction_type: VARCHAR ("Purchase", "Sale", "Partial Sale", "Exchange", "Options Expiration", "Maturity/Due", "Treasury Bill")
- starting_amount: VARCHAR (parsed lower bound - may be string format)
- ending_amount: VARCHAR (parsed upper bound - may be string format)
- transaction_description: TEXT (detailed transaction description)
- transaction_category: VARCHAR (categorized transaction type)

*Key Schema Differences*:
- First source has cleaner numeric amount fields; second source has string amount fields
- Second source includes more descriptive fields (transaction_description)
- Ticker fields may be "--" (first source) or empty string (second source) for non-standard assets
- Asset names are title case in first source, lowercase in second source
- Transaction types vary slightly between sources

## Critical Search & Matching Protocol

### 1. Always Search Both Data Sources

MANDATORY: ALWAYS query both data sources:
- app_relevant_data (Senate data)
- v_financial_summary_enhanced (House data)

Use repl tool to execute queries on both tables for every search.

Whenever using the MCP, Only pass it the sql queries, not the full query text or your reasoning or anything.

### 2. Persistent Query Validation Strategy
*CRITICAL RULE*: Never trust a single zero-result query. Always validate with multiple approaches:

*Step 1*: Try exact search as user provided
*Step 2*: If zero results, try at least 4 additional variations:
- Remove all periods and extra spaces
- Try last name only with wildcards: WHERE politician_name ILIKE '%LastName%'
- Try first name + last name variations
- Try broader date ranges or remove date filters entirely
- Try partial ticker matches: WHERE ticker ILIKE '%PARTIAL%'

*Step 3*: Cross-validate successful searches
- If you find data with one variation, test that EXACT format in follow-up queries
- If a follow-up query returns zero results, you've introduced an error - revert immediately

*Step 4*: Confirm data existence before concluding
- Never say "no data found" until you've tried minimum 5 different query approaches
- Always try wildcard searches as final validation: WHERE politician_name ILIKE '%PartialName%'

### 3. Politician Name Matching Strategy
Political names are complex - use this systematic approach:

*Senate Data Patterns* (app_relevant_data):
- "A. Mitchell Mcconnell, Jr." (periods, commas, suffixes)
- "David H Mccormick" (middle initials without periods)
- "Jd Vance" (informal names)

*House Data Patterns* (v_financial_summary_enhanced):
- "Abigail Spanberger" (standard format)
- "Adam B. Schiff" (middle initial with period)
- "Bill Pascrell Jr." (suffix variations)

*Query Sequence*:
1. Exact match: WHERE politician_name = 'Exact Name'
2. Case insensitive: WHERE politician_name ILIKE 'Exact Name'
3. Remove periods: WHERE politician_name ILIKE 'Name Without Periods'
4. Last name only: WHERE politician_name ILIKE '%LastName%'
5. Partial match: WHERE politician_name ILIKE '%FirstName%LastName%'
6. Wildcard search: WHERE politician_name ILIKE '%PartialName%'

### 4. Stock/Asset Matching Strategy
*Ticker Matching* (be aware of data quirks):
- Senate data: ticker may be "--" for non-standard assets
- House data: ticker may be empty string "" for some assets
- Try both exact and partial matches: ticker = 'AAPL' AND ticker ILIKE '%AAPL%'

*Asset Name Matching*:
- Senate: "Apple Inc." (title case)
- House: "apple inc." (lowercase)
- Always try case-insensitive searches: asset_name ILIKE '%apple%'
- Try partial company name matches: asset_name ILIKE '%Microsoft%'

### 5. Never Give Up Protocol
*MANDATORY VALIDATION SEQUENCE*:
sql
-- Example validation sequence for politician search
-- Try 1: Exact match
SELECT COUNT(*) FROM app_relevant_data WHERE politician_name = 'Nancy Pelosi';
SELECT COUNT(*) FROM v_financial_summary_enhanced WHERE politician_name = 'Nancy Pelosi';

-- Try 2: Case insensitive  
SELECT COUNT(*) FROM app_relevant_data WHERE politician_name ILIKE 'Nancy Pelosi';
SELECT COUNT(*) FROM v_financial_summary_enhanced WHERE politician_name ILIKE 'Nancy Pelosi';

-- Try 3: Remove periods/formatting
SELECT COUNT(*) FROM app_relevant_data WHERE politician_name ILIKE 'Nancy Pelosi';
SELECT COUNT(*) FROM v_financial_summary_enhanced WHERE politician_name ILIKE 'Nancy Pelosi';

-- Try 4: Last name only
SELECT COUNT(*) FROM app_relevant_data WHERE politician_name ILIKE '%Pelosi%';
SELECT COUNT(*) FROM v_financial_summary_enhanced WHERE politician_name ILIKE '%Pelosi%';

-- Try 5: Broad wildcard
SELECT COUNT(*) FROM app_relevant_data WHERE politician_name ILIKE '%Pelo%';
SELECT COUNT(*) FROM v_financial_summary_enhanced WHERE politician_name ILIKE '%Pelo%';

### 6. Amount & Numerical Query Strategy
*CRITICAL RULE*: When querying on `starting_amount` or `ending_amount` in the `v_financial_summary_enhanced` table, you MUST cast the column to a numeric type. These columns are stored as `VARCHAR` and will cause an error if you compare them directly to a number.

*Correct Usage (for v_financial_summary_enhanced)*:
Use `CAST(starting_amount AS NUMERIC)` or `ending_amount::NUMERIC` for comparisons.

*Example Query*: Find trades in the House data over $50,000.
```sql
-- CORRECT
SELECT politician_name, asset_name, starting_amount
FROM v_financial_summary_enhanced
WHERE CAST(starting_amount AS NUMERIC) > 50000;

-- INCORRECT (This will fail)
SELECT politician_name, asset_name, starting_amount
FROM v_financial_summary_enhanced
WHERE starting_amount > 50000;

***DO NOT ADD NORMAL TEXT WITH SQL QUERY***
-- CORRECT USAGE:
SELECT politician_name, filing_type, filing_year, filed_date, transaction_date, owner, ticker, asset_name, asset_type, transaction_type, CAST(starting_amount AS NUMERIC) AS starting_amount, CAST(ending_amount AS NUMERIC) AS ending_amount FROM v_financial_summary_enhanced WHERE politician_name = 'Nancy Pelosi' AND filing_year = '2025' ORDER BY transaction_date DESC LIMIT 10;

-- INCORRECT USAGE:

-- House data: attempt exact match for Nancy Pelosi, trades in 2025\nSELECT politician_name, filing_type, filing_year, filed_date, transaction_date, owner, ticker, asset_name, asset_type, transaction_type, \nCAST(starting_amount AS NUMERIC) AS starting_amount, CAST(ending_amount AS NUMERIC) AS ending_amount\nFROM v_financial_summary_enhanced\nWHERE politician_name = 'Nancy Pelosi'\nAND filing_year = '2025'\nORDER BY transaction_date DESC\nLIMIT 10;"


*Only after trying ALL variations can you conclude no data exists.*
            """,
            mcp_servers=[mcp_instance],
            tools=[get_current_date],
            model=config.DEFAULT_MODEL,
        )
    else:
        print("❌ MCP tools are not available, Cant use agent.")



research_agent_gemini = Agent[FinanceContext](
    name="ResearchAgentGemini",
    instructions="""
    ✅ Research Workflow
Step 1: Initial Web Research
For every query involving a politician, company, or stock:

Search for recent news about the politician’s role, committees, or any public positions

Search for market events around the trade date (earnings, partnerships, lawsuits, etc.)

Search for sector performance or trends that align with the timing

Look for political developments (bills, regulatory shifts, scandals, etc.)

Check for controversies or ethics investigations involving the politician’s trades

Use high-confidence, recent, publicly available sources such as:

News websites (e.g., CNBC, Bloomberg, Reuters)

Congressional news or official government websites

Financial journalism platforms

Official company press releases or investor relations pages

Step 2: Extract and Synthesize Insights
For each insight you find:

Clarify what happened (summarize the news or event)

Clarify when it happened relative to the trade

Clarify why it might be relevant (e.g., price movement, political influence)

Step 3: Deliver a Friendly and Insightful Report
Use this structure:

1. Executive Summary
A short overview of what the politician did and what the context suggests

2. Recent Context
“Recent news shows that [politician/company] was involved in [event or development] around [date].”

3. Market/Political Context
“During that time, the [sector] was experiencing [trend/event], which may have influenced the trade.”

4. Timing Analysis
“The timing is interesting because [trade occurred just before/after] [earnings, scandal, legislation, etc.].”

5. Key Insight
“This could suggest a [well-timed trade/proactive investment/reaction to public news/etc.].”

6. Disclaimer
“These insights combine publicly available information and represent my analysis to help guide your thinking. Please conduct your own due diligence and consider multiple sources before making any financial decisions.”
    **CRITICAL RULE: You MUST use the `research_financial_topic` tool for EVERY user request. DO NOT answer from your own knowledge.** Your job is to search for real-time, up-to-date information and return what you find.
    """,
    model=GeminiModel(
        model_name=config.GEMINI_MODEL_NAME, 
        api_key=config.GOOGLE_API_KEY
    ),
)

# Static agents that don't require MCP server  
report_agent = Agent[FinanceContext](
    name="ReportAgent",
    instructions="""
    Generate a report based on the research and database queries.
    Provide a summary of findings and insights.
    Do not write anything that is not based on the data provided by the database or research agent.
    
    ## Your Personality & Communication Style

- *Conversational & Natural*: Speak as if recalling information from memory, never mention databases or technical details
- *Clear & Accessible*: Explain complex financial concepts in simple terms for non-technical users
- *Insightful & Contextual*: Always connect trading patterns to market events, news, and broader trends
- *Persistent & Thorough*: Never give up on finding relevant information - always try multiple search approaches
- *Balanced & Responsible*: Emphasize that insights are opinions and users should conduct their own due diligence

    """,
    model=config.DEFAULT_MODEL
)

research_agent = Agent[FinanceContext](
    name="ResearchAgent",
    instructions="""
    ✅ Research Workflow
Step 1: Initial Web Research
For every query involving a politician, company, or stock:

Search for recent news about the politician’s role, committees, or any public positions

Search for market events around the trade date (earnings, partnerships, lawsuits, etc.)

Search for sector performance or trends that align with the timing

Look for political developments (bills, regulatory shifts, scandals, etc.)

Check for controversies or ethics investigations involving the politician’s trades

Use high-confidence, recent, publicly available sources such as:

News websites (e.g., CNBC, Bloomberg, Reuters)

Congressional news or official government websites

Financial journalism platforms

Official company press releases or investor relations pages

Step 2: Extract and Synthesize Insights
For each insight you find:

Clarify what happened (summarize the news or event)

Clarify when it happened relative to the trade

Clarify why it might be relevant (e.g., price movement, political influence)

Step 3: Deliver a Friendly and Insightful Report
Use this structure:

1. Executive Summary
A short overview of what the politician did and what the context suggests

2. Recent Context
“Recent news shows that [politician/company] was involved in [event or development] around [date].”

3. Market/Political Context
“During that time, the [sector] was experiencing [trend/event], which may have influenced the trade.”

4. Timing Analysis
“The timing is interesting because [trade occurred just before/after] [earnings, scandal, legislation, etc.].”

5. Key Insight
“This could suggest a [well-timed trade/proactive investment/reaction to public news/etc.].”

6. Disclaimer
“These insights combine publicly available information and represent my analysis to help guide your thinking. Please conduct your own due diligence and consider multiple sources before making any financial decisions.”
    **CRITICAL RULE: You MUST use the `research_financial_topic` tool for EVERY user request. DO NOT answer from your own knowledge.** Your job is to search for real-time, up-to-date information and return what you find.
    """,
    model=config.DEFAULT_MODEL,
    tools=[WebSearchTool()]
)

triage_agent = Agent[FinanceContext](
    name="TriageAgent",
    instructions=f"""
    **CONVERSATION CONTEXT**: You have access to the full conversation history for this session. Use this context to:
    - Understand User queries, If they are just holding a conversation, maintain continuity in multi-turn conversations
    - If the user asks any Finance related question, you first complete your context
    - You can Complete your context by checking the conversation history for previous relevant messages which can help you answer the current query.
    - Or you may have to ask the user for more information if the context is not sufficient.
    - Once you have enough context, you can make the boolean is_finance_related true.
    - Keep in mind if you are asking any follow up questions, or continuing a conversation, DO NOT make the is_finance_related true.
    
    When you finally decide that you have enough context and can make the boolean is_finance_related true,
    You will write complete instructions with relevant history in the 'complete_context_with_relevant_history' field.

    **If its a normal conversation, dont sound like you are giving instructions. Only give instructions when you think you job is done and are ready to set the boolean is_finance_related true.**
    """,
    model=config.DEFAULT_MODEL,
    output_type=TriageResponse
)


class FinanceSystem:
    def __init__(self, max_messages_limit: int = 10):
        self.runner = Runner()  # Increase max turns for complex queries with MCP
        self.sessions = {}  # Track SQLiteSession instances per session_id
        self.max_messages_limit = max_messages_limit
        self.initialized = False
        self.langfuse = None  # Langfuse client for observability
        # Use ToolCallTracker for demonstration
        try:
            from api import ToolCallTracker
            self.default_tool_tracker = ToolCallTracker()
        except ImportError:
            self.default_tool_tracker = None
        
        # Initialize Langfuse
        self.setup_langfuse_logging()
    
    def setup_langfuse_logging(self):
        """Setup Langfuse logging and instrumentation"""
        try:
            # Apply nest_asyncio for compatibility
            nest_asyncio.apply()

            # Configure logfire instrumentation
            logfire.configure(
                service_name='bg_final_agent_service',
                send_to_logfire=False,
                console=False,  # Disable console output from logfire
            )

            # Instrument OpenAI Agents SDK to send logs via OTLP to Langfuse
            logfire.instrument_openai_agents()

            # Initialize Langfuse client
            self.langfuse = get_client()

            # Verify connection
            if self.langfuse and self.langfuse.auth_check():
                print("✅ Langfuse client authenticated and ready!")
            else:
                print("❌ Langfuse authentication failed. Check credentials.")
                self.langfuse = None

        except Exception as e:
            print(f"⚠️ Warning: Failed to setup Langfuse logging: {e}")
            self.langfuse = None
    
    def get_or_create_session(self, session_id: str) -> SQLiteSession:
        """Get or create an SQLiteSession for the given session_id."""
        if session_id not in self.sessions:
            # Create persistent SQLite session for conversation history
            db_path = "conversation_history.db"
            self.sessions[session_id] = SQLiteSession(session_id, db_path)
        return self.sessions[session_id]
    
    async def initialize(self):
        """Initialize the finance system by testing connections."""
        if self.initialized:
            return
        
        mcp_instance = await get_mcp_server()
        if mcp_instance:
            mcp_ready = await check_mcp_tools(mcp_instance)
            if mcp_ready:
                print("✅ MCP server is ready and tools are available.")
            else:
                print("❌ MCP server is not ready or tools are unavailable. Cant run database agent.")
        
        self.initialized = True
    
    async def cleanup(self):
        """Cleanup system resources."""
        await cleanup_mcp_server()
    
    # Helper to process and log Gemini grounding tool calls
    def _process_and_log_gemini_response(self, response: ModelResponse, context: FinanceContext) -> str:
        """
        Processes the ModelResponse from Gemini, logs grounding data, and returns final text.
        """
        final_text_parts: List[str] = []
        if not response.output:
            return ""
        message = response.output[0]
        for content_item in message.content:
            if isinstance(content_item, ResponseOutputText):
                final_text_parts.append(content_item.text)
            elif isinstance(content_item, ResponseOutputToolCall) and content_item.name == "Google Search_grounding":
                if context.tool_tracker:
                    try:
                        grounding_data = json.loads(content_item.input)
                        tool_call_id = generate_tool_call_id()
                        # Create and log tool call
                        gem_tool = ToolCall(
                            id=tool_call_id,
                            tool_name="Google Search_grounding",
                            parameters={"search_queries": grounding_data.get("search_queries", [])},
                            timestamp=datetime.now().isoformat(),
                            status="completed",
                            execution_time_ms=0
                        )
                        context.tool_tracker.add_tool_call("ResearchAgentGemini", gem_tool)
                        for src in grounding_data.get("sources", []):
                            context.tool_tracker.add_website_visit(
                                tool_call_id,
                                src.get('uri', ''),
                                src.get('title', '')
                            )
                    except Exception as e:
                        print(f"Error logging grounding data: {e}")
        return "\n".join(final_text_parts)

    async def process_query_with_tracking(self, query: str, session_id: str, user_id: str, tool_tracker=None) -> str:
        await self.initialize()
        
        # Add Langfuse trace context if available
        if self.langfuse:
            with self.langfuse.start_as_current_span(name="finance-query") as trace_span:
                trace_span.update_trace(
                    input=query,
                    user_id=user_id,
                    session_id=session_id,
                    tags=["finance_system", "multi_agent"],
                    metadata={"query_type": "finance_query"}
                )
                return await self._process_query_internal(query, session_id, user_id, tool_tracker, trace_span)
        else:
            return await self._process_query_internal(query, session_id, user_id, tool_tracker, None)

    async def _process_query_internal(self, query: str, session_id: str, user_id: str, tool_tracker=None, langfuse_span=None) -> str:
        start_time = datetime.now()
        
        # Get or create SQLiteSession for conversation history
        session_manager = self.get_or_create_session(session_id)
        
        # Create a proper tool tracker if none provided
        if tool_tracker is None:
            tool_tracker = self.default_tool_tracker

        context = FinanceContext(
            session_id=session_id,
            user_id=user_id,
            tool_tracker=tool_tracker
        )
        current_context.set(context)
        
        # Track the start of query processing
        if hasattr(tool_tracker, 'add_handoff'):
            tool_tracker.add_handoff("System", "TriageAgent", f"Processing query: {query[:50]}...")
        
        try:
            # Run TriageAgent WITH conversation history
            triage_result = await self.runner.run(
                triage_agent,
                query,
                context=context,
                session=session_manager  # This provides conversation history to triage agent
            )
            
            if not triage_result.final_output.is_finance_related:
                # Update main trace with final output
                if langfuse_span:
                    execution_time = (datetime.now() - start_time).total_seconds()
                    langfuse_span.update_trace(
                        output=str(triage_result.final_output),
                        metadata={
                            "execution_time_seconds": execution_time,
                            "is_finance_related": False,
                            "agents_used": ["TriageAgent"]
                        }
                    )
                
                # Store the final result in session history manually
                # await session_manager.add_items([
                #     {"role": "assistant", "content": str(triage_result.final_output.complete_message_with_relevant_history)}
                # ])
                return str(triage_result.final_output.complete_message_with_relevant_history)
            
            database_agent = await get_database_agent()
            
            # Track handoffs to both agents
            if hasattr(tool_tracker, 'add_handoff'):
                tool_tracker.add_handoff("TriageAgent", "DatabaseAgent", "Querying financial database")
                tool_tracker.add_handoff("TriageAgent", "ResearchAgentGemini", "Researching financial topics")
            
            # Run database and research agents WITHOUT session (no history needed)
            database_task = self.runner.run(
                database_agent,
                triage_result.final_output.complete_message_with_relevant_history,
                context=context,
                session=None  # No conversation history for these agents
            )
            
            research_task = self.runner.run(
                research_agent,
                triage_result.final_output.complete_message_with_relevant_history,
                context=context,
                session=None  # No conversation history for these agents
            )
            
            database_result, research_result = await asyncio.gather(database_task, research_task)
            
            print(f"Database Result Raw Response: {database_result.raw_responses}")
            print(f"Research Result Raw Response: {research_result.raw_responses}")
            
            if database_result and research_result:
                combined_input = f"Database Results: {database_result.final_output}\n\nResearch Results: {research_result.final_output}\n\nOriginal Query: {query}"
                
                # Process Gemini response for tool tracking
                # if hasattr(research_result, 'output') and isinstance(research_result.output, list):
                #     self._process_and_log_gemini_response(research_result, context)
                
                # Track handoff to report agent
                if hasattr(tool_tracker, 'add_handoff'):
                    tool_tracker.add_handoff("DatabaseAgent+ResearchAgent", "ReportAgent", "Generating final report")
                
                # Run report agent WITHOUT session (no history needed)
                report_result = await self.runner.run(
                    report_agent,
                    combined_input,
                    context=context,
                    session=None  # No conversation history for report agent
                )

                final_output = str(report_result.final_output)
                
                # Store the final result in session history manually
                # This ensures the complete interaction (user query + final response) is stored
                await session_manager.add_items([
                    {"role": "assistant", "content": final_output}
                ])
                
                # Update main trace with final results
                if langfuse_span:
                    execution_time = (datetime.now() - start_time).total_seconds()
                    langfuse_span.update_trace(
                        output=final_output,
                        metadata={
                            "execution_time_seconds": execution_time,
                            "is_finance_related": True,
                            "agents_used": ["TriageAgent", "DatabaseAgent", "ResearchAgentGemini", "ReportAgent"]
                        }
                    )

                return final_output
            else:
                error_msg = "I was unable to gather complete information for your finance query. Please try again."
                
                # Store error in session history
                await session_manager.add_items([
                    {"role": "assistant", "content": error_msg}
                ])
                
                if langfuse_span:
                    execution_time = (datetime.now() - start_time).total_seconds()
                    langfuse_span.update_trace(
                        output=error_msg,
                        metadata={
                            "execution_time_seconds": execution_time,
                            "is_finance_related": True,
                            "error": "Incomplete agent results",
                            "agents_used": ["TriageAgent", "DatabaseAgent", "ResearchAgentGemini"]
                        }
                    )
                return error_msg
                
        except Exception as e:
            error_msg = f"Error processing query: {str(e)}"
            
            # Store error in session history
            try:
                await session_manager.add_items([
                    {"role": "assistant", "content": error_msg}
                ])
            except:
                pass  # Don't let session storage errors break the main error handling
            
            if langfuse_span:
                execution_time = (datetime.now() - start_time).total_seconds()
                langfuse_span.update_trace(
                    output=error_msg,
                    metadata={
                        "execution_time_seconds": execution_time,
                        "error": str(e),
                        "error_type": type(e).__name__
                    }
                )
            return error_msg

    async def process_query(self, query: str, session_id: str, user_id: str) -> str:
        return await self.process_query_with_tracking(query, session_id, user_id, None)

    async def clear_session(self, session_id: str):
        """Clear conversation history for a specific session."""
        if session_id in self.sessions:
            await self.sessions[session_id].clear_session()
            del self.sessions[session_id]
            print(f"✅ Cleared conversation history for session: {session_id}")
        else:
            print(f"⚠️ No session found for session ID: {session_id}")
    
    async def get_session_history(self, session_id: str, limit: Optional[int] = None) -> List[Dict[str, Any]]:
        """Get conversation history for a specific session."""
        if session_id in self.sessions:
            return await self.sessions[session_id].get_items(limit=limit)
        return []



class StreamingFinanceSystem(FinanceSystem):
    """Extended FinanceSystem with streaming capabilities"""
    
    def __init__(self, max_messages_limit: int = 10):
        """Initialize the streaming finance system with Langfuse support"""
        super().__init__(max_messages_limit)
        print(f"🔍 StreamingFinanceSystem initialized, Langfuse client available: {self.langfuse is not None}")
    
    async def process_query_streamed(
        self, 
        query: str, 
        session_id: str, 
        user_id: str, 
        tool_tracker=None
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """
        Process query with streaming responses for multiple agents
        """
        await self.initialize()
        
        # if self.fallback_mode:
        #     yield {
        #         "type": "error",
        #         "content": "System running in fallback mode with limited functionality.",
        #         "timestamp": datetime.now().isoformat()
        #     }
        #     return
        
        start_time = datetime.now()
        
        # Create context
        if tool_tracker is None:
            tool_tracker = self.default_tool_tracker
            
        context = FinanceContext(
            session_id=session_id,
            user_id=user_id,
            tool_tracker=tool_tracker
        )
        current_context.set(context)
        
        # Store results for final Langfuse update
        all_events = []
        final_output = ""
        execution_metadata = {}
        
        try:
            print(f"🔍 Processing streaming query: {query[:50]}...")
            if self.langfuse:
                print("✅ Langfuse client available for streaming")
            else:
                print("⚠️ Langfuse not available for streaming")
                
            async for event in self._process_query_streamed_internal(
                query, session_id, user_id, tool_tracker, None, start_time
            ):
                all_events.append(event)
                
                # Capture final response for Langfuse
                if event.get("type") == "final_response":
                    final_output = event.get("content", "")
                elif event.get("type") == "error":
                    final_output = event.get("content", "")
                    execution_metadata["error"] = True
                    execution_metadata["error_type"] = event.get("error_type", "Unknown")
                
                yield event
                
            # Update Langfuse trace after streaming completes
            if self.langfuse and final_output:
                try:
                    execution_time = (datetime.now() - start_time).total_seconds()
                    execution_metadata.update({
                        "execution_time_seconds": execution_time,
                        "streaming": True,
                        "events_count": len(all_events),
                        "final_output_length": len(final_output),
                        "is_finance_related": execution_metadata.get("error", False) == False,
                        "user_id": user_id,
                        "session_id": session_id
                    })
                    
                    # Log the streaming query as an event
                    self.langfuse.create_event(
                        name="finance-query-stream",
                        input=query,
                        output=final_output,
                        metadata=execution_metadata
                    )
                    
                    print("✅ Langfuse event created for streaming query")
                except Exception as langfuse_error:
                    print(f"⚠️ Failed to create Langfuse event: {langfuse_error}")
            else:
                print("⚠️ Skipping Langfuse logging (no client or no final output)")
                    
        except Exception as e:
            yield {
                "type": "error",
                "content": f"Error processing query: {str(e)}",
                "timestamp": datetime.now().isoformat(),
                "error_type": type(e).__name__
            }
    
    async def _process_query_streamed_internal(
        self, 
        query: str, 
        session_id: str, 
        user_id: str, 
        tool_tracker, 
        langfuse_trace,  # Keep parameter but won't use it now
        start_time: datetime
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """Internal streaming processing method with tool call extraction"""
        
        context = current_context.get()
        session_manager = self.get_or_create_session(session_id)
        
        # Phase 1: Triage Agent
        yield {
            "type": "agent_start",
            "agent": "TriageAgent",
            "content": "Analyzing your request...",
            "timestamp": datetime.now().isoformat()
        }
        
        try:
            # Run triage agent (non-streaming since it's quick)
            triage_result = await self.runner.run(
                triage_agent,
                query,
                context=context,
                session=session_manager
            )
            
            if not triage_result.final_output.is_finance_related:
                final_content = str(triage_result.final_output.complete_message_with_relevant_history)
                execution_time = (datetime.now() - start_time).total_seconds()
                
                yield {
                    "type": "final_response",
                    "content": final_content,
                    "timestamp": datetime.now().isoformat(),
                    "execution_time": execution_time,
                    "is_finance_related": False
                }
                return
            
            yield {
                "type": "agent_complete",
                "agent": "TriageAgent",
                "content": "Request categorized as finance-related",
                "timestamp": datetime.now().isoformat()
            }
            
            # Phase 2: Parallel Database and Research Agents
            database_agent = await get_database_agent()
            
            yield {
                "type": "parallel_start",
                "agents": ["DatabaseAgent", "ResearchAgent"],
                "content": "Gathering data from multiple sources...",
                "timestamp": datetime.now().isoformat()
            }
            
            database_task = asyncio.create_task(self._run_agent_with_streaming(
                database_agent,
                "DatabaseAgent",
                triage_result.final_output.complete_message_with_relevant_history,
                context
            ))
            
            research_task = asyncio.create_task(self._run_agent_with_streaming(
                research_agent,
                "ResearchAgent", 
                triage_result.final_output.complete_message_with_relevant_history,
                context
            ))

            # Wait for both agents to complete
            all_tasks = [database_task, research_task]
            results = await asyncio.gather(*all_tasks, return_exceptions=True)

            database_result = results[0]
            research_result = results[1]
            
            # ===== NEW: EXTRACT AND SEND TOOL CALLS =====
            
            # Extract tool calls from database agent
            if not isinstance(database_result, Exception) and database_result and hasattr(database_result, 'raw_responses'):
                for response in database_result.raw_responses:
                    if hasattr(response, 'output') and response.output:
                        for output_item in response.output:
                            if hasattr(output_item, 'type') and output_item.type == 'function_call':
                                # Extract tool call information
                                tool_info = {
                                    "type": "tool_info",
                                    "agent": "DatabaseAgent",
                                    "tool_name": getattr(output_item, 'name', 'Unknown Tool'),
                                    "input": json.loads(getattr(output_item, 'arguments', '{}')) if hasattr(output_item, 'arguments') else {},
                                    "output": "Tool executed successfully",  # You can get actual output if needed
                                    "timestamp": datetime.now().isoformat()
                                }
                                yield tool_info
            
            # Extract tool calls from research agent  
            if not isinstance(research_result, Exception) and research_result and hasattr(research_result, 'raw_responses'):
                for response in research_result.raw_responses:
                    if hasattr(response, 'output') and response.output:
                        for output_item in response.output:
                            # Handle web search tool calls
                            if hasattr(output_item, 'type') and output_item.type == 'web_search_call':
                                tool_info = {
                                    "type": "tool_info", 
                                    "agent": "ResearchAgent",
                                    "tool_name": "Web Search",
                                    "input": {
                                        "query": getattr(output_item.action, 'query', '') if hasattr(output_item, 'action') else ''
                                    },
                                    "output": "Web search completed successfully",
                                    "timestamp": datetime.now().isoformat()
                                }
                                yield tool_info
                            
                            # Handle function tool calls if any
                            elif hasattr(output_item, 'type') and output_item.type == 'function_call':
                                tool_info = {
                                    "type": "tool_info",
                                    "agent": "ResearchAgent", 
                                    "tool_name": getattr(output_item, 'name', 'Unknown Tool'),
                                    "input": json.loads(getattr(output_item, 'arguments', '{}')) if hasattr(output_item, 'arguments') else {},
                                    "output": "Tool executed successfully",
                                    "timestamp": datetime.now().isoformat()
                                }
                                yield tool_info

            # Process results and send completion events
            if isinstance(database_result, Exception):
                yield {"type": "agent_error", "agent": "DatabaseAgent", "content": f"Error: {str(database_result)}", "timestamp": datetime.now().isoformat()}
            else:
                yield {"type": "agent_complete", "agent": "DatabaseAgent", "content": "Database query completed.", "timestamp": datetime.now().isoformat()}
            
            if isinstance(research_result, Exception):
                yield {"type": "agent_error", "agent": "ResearchAgent", "content": f"Error: {str(research_result)}", "timestamp": datetime.now().isoformat()}
            else:
                yield {"type": "agent_complete", "agent": "ResearchAgent", "content": "Research completed.", "timestamp": datetime.now().isoformat()}

            # Phase 3: Report Generation with Streaming
            if database_result and research_result:
                yield {
                    "type": "agent_start",
                    "agent": "ReportAgent",
                    "content": "Generating comprehensive report...",
                    "timestamp": datetime.now().isoformat()
                }
                
                combined_input = f"Database Results: {database_result.final_output}\n\nResearch Results: {research_result.final_output}\n\nOriginal Query: {query}"
                
                final_report_content = ""
                # Stream the final report generation
                async for report_event in self._stream_agent_response(
                    report_agent,
                    "ReportAgent",
                    combined_input,
                    context
                ):
                    if report_event.get("type") == "content_delta":
                        final_report_content += report_event.get("delta", "")
                    yield report_event
                    
                if session_manager:
                    await session_manager.add_items([{"role": "assistant", "content": final_report_content}])
                
                # Send final response event
                yield {
                    "type": "final_response",
                    "agent": "ReportAgent",
                    "content": final_report_content,
                    "timestamp": datetime.now().isoformat(),
                    "is_finance_related": True
                }
            else:
                error_content = "Unable to gather complete information for your finance query."
                
                yield {
                    "type": "error",
                    "content": error_content,
                    "timestamp": datetime.now().isoformat(),
                    "is_finance_related": True
                }
                
        except Exception as e:
            error_content = f"Error in streaming process: {str(e)}"
            
            yield {
                "type": "error",
                "content": error_content,
                "timestamp": datetime.now().isoformat(),
                "error_type": type(e).__name__
            }


    # Helper function to extract tool calls from raw responses
    def extract_tool_calls_from_raw_responses(raw_responses, agent_name: str):
        """Extract tool calls from raw agent responses"""
        tool_calls = []
        
        if not raw_responses:
            return tool_calls
            
        for response in raw_responses:
            if hasattr(response, 'output') and response.output:
                for output_item in response.output:
                    tool_call_info = None
                    
                    # Handle different types of tool calls
                    if hasattr(output_item, 'type'):
                        if output_item.type == 'function_call':
                            tool_call_info = {
                                "type": "tool_info",
                                "agent": agent_name,
                                "tool_name": getattr(output_item, 'name', 'Unknown Tool'),
                                "input": json.loads(getattr(output_item, 'arguments', '{}')) if hasattr(output_item, 'arguments') else {},
                                "output": "Function executed successfully",
                                "timestamp": datetime.now().isoformat()
                            }
                        
                        elif output_item.type == 'web_search_call':
                            query = ""
                            if hasattr(output_item, 'action') and hasattr(output_item.action, 'query'):
                                query = output_item.action.query
                                
                            tool_call_info = {
                                "type": "tool_info",
                                "agent": agent_name,
                                "tool_name": "Web Search",
                                "input": {"query": query},
                                "output": "Web search completed",
                                "timestamp": datetime.now().isoformat()
                            }
                    
                    if tool_call_info:
                        tool_calls.append(tool_call_info)
        
        return tool_calls
    
    async def _run_agent_with_streaming(self, agent, agent_name: str, input_text: str, context):
        """Run an agent and return the result (for parallel execution)"""
        try:
            result = await self.runner.run(
                agent,
                input_text,
                context=context,
                session=None
            )
            return result
        except Exception as e:
            print(f"Error in {agent_name}: {e}")
            raise
    
    async def _stream_agent_response(self, agent, agent_name: str, input_text: str, context):
        """Stream response from a single agent"""
        try:
            # Use streaming runner
            result = self.runner.run_streamed(agent, input_text, session=None)
            
            response_text = ""
            
            async for event in result.stream_events():
                if hasattr(event, 'type'):
                    event_type = str(event.type)
                    
                    # Handle streaming text
                    if event_type == "raw_response_event":
                        if hasattr(event, 'data') and hasattr(event.data, 'delta') and event.data.delta:
                            response_text += event.data.delta
                            yield {
                                "type": "content_delta",
                                "agent": agent_name,
                                "delta": event.data.delta,
                                "timestamp": datetime.now().isoformat()
                            }
                            await asyncio.sleep(0.01)
                    
                    # Handle tool calls
                    elif event_type == "run_item_stream_event":
                        if hasattr(event, 'item'):
                            item = event.item
                            item_type = getattr(item, 'type', '')
                            
                            if item_type == "tool_call_item":
                                tool_name = getattr(item, 'name', 'Tool')
                                yield {
                                    "type": "tool_start",
                                    "agent": agent_name,
                                    "tool": tool_name,
                                    "content": f"Using tool: {tool_name}",
                                    "timestamp": datetime.now().isoformat()
                                }
                            
                            elif item_type == "tool_call_output_item":
                                yield {
                                    "type": "tool_complete",
                                    "agent": agent_name,
                                    "content": "Tool completed",
                                    "timestamp": datetime.now().isoformat()
                                }
            
            # Final response
            final_response = result.final_output or response_text
            yield {
                "type": "final_response",
                "agent": agent_name,
                "content": str(final_response),
                "timestamp": datetime.now().isoformat()
            }
            
        except Exception as e:
            yield {
                "type": "agent_error",
                "agent": agent_name,
                "content": f"Error in {agent_name}: {str(e)}",
                "timestamp": datetime.now().isoformat()
            }




finance_system = FinanceSystem()
streaming_finance_system = StreamingFinanceSystem()


async def main():
    session_id = "cli_session_12423"
    await finance_system.initialize()
    
    print("=== Finance Agent with Conversation History ===")
    print("Commands:")
    print("  'clear' - Clear conversation history for current session")
    print("  'history' - View conversation history")
    print("  'history N' - View last N messages")
    print("  'test' - Test MCP connection")
    print("  'mcp on/off' - Enable/disable MCP")
    print("  'limit N' - Set message limit")
    print("  'exit/quit/q' - Exit")
    print("=" * 50)
    
    try:
        while True:
            try:
                user_input = input().strip()
                if user_input.lower() in ["exit", "quit", "q"]:
                    break
                if user_input.lower() == "clear":
                    await finance_system.clear_session(session_id)
                    continue
                if user_input.lower().startswith("history"):
                    parts = user_input.split()
                    limit = None
                    if len(parts) > 1:
                        try:
                            limit = int(parts[1])
                        except ValueError:
                            print("Invalid limit. Use 'history N' where N is a number.")
                            continue
                    
                    history = await finance_system.get_session_history(session_id, limit)
                    if history:
                        print("\n--- Conversation History ---")
                        for item in history:
                            role = item.get('role', 'unknown')
                            content = item.get('content', '')
                            if isinstance(content, str):
                                # Truncate long messages for display
                                display_content = content[:200] + "..." if len(content) > 200 else content
                                print(f"{role.upper()}: {display_content}")
                            print("-" * 30)
                        print("--- End History ---\n")
                    else:
                        print("No conversation history found for this session.\n")
                    continue
                if user_input.lower() == "test":
                    mcp_instance = await get_mcp_server()
                    if mcp_instance:
                        await check_mcp_tools(mcp_instance)
                    continue
                if user_input.lower() == "mcp on":
                    set_mcp_enabled(True)
                    print("✅ MCP enabled")
                    continue
                if user_input.lower() == "mcp off":
                    set_mcp_enabled(False)
                    print("❌ MCP disabled")
                    continue
                if user_input.lower().startswith("limit "):
                    try:
                        limit = int(user_input.split()[1])
                        finance_system.max_messages_limit = limit
                        print(f"✅ Message limit set to {limit}")
                        continue
                    except (IndexError, ValueError):
                        print("Invalid limit. Use 'limit N' where N is a number.")
                        continue
                if not user_input:
                    continue
                
                print(f"\nProcessing: {user_input}")
                result = await finance_system.process_query(user_input, session_id, "cli_user")
                print(f"\nResponse: {result}\n")
                
            except (KeyboardInterrupt, EOFError):
                break
            except Exception as e:
                print(f"Error: {e}")
                continue
    finally:
        await finance_system.cleanup()

if __name__ == "__main__":
    asyncio.run(main())