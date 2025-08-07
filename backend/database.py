import asyncio
import os
import json
import uuid
from typing import Dict, Any, List, Optional, AsyncGenerator
from dataclasses import dataclass
from datetime import datetime
import contextvars
import logging
from contextlib import asynccontextmanager
from agents.mcp import MCPServerStdio
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy import text, MetaData, Table, inspect
from sqlalchemy.exc import SQLAlchemyError, OperationalError, TimeoutError as SQLTimeoutError
from sqlalchemy.pool import QueuePool
import asyncpg
from agents import Agent, ModelSettings, function_tool
from schemas import SQLQueryRequest, SQLQueryResponse
import config
from dotenv import load_dotenv
# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
load_dotenv()
use_mcp = False  # Global flag to control MCP usage
mcp_server: Optional[MCPServerStdio] = None  # Global MCP server instance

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

@dataclass
class DatabaseConnectionState:
    """Track database connection health"""
    is_connected: bool = False
    last_connection_attempt: Optional[datetime] = None
    connection_failures: int = 0
    last_error: Optional[str] = None
    engine_created: bool = False

class PostgreSQLFallbackManager:
    """
    Persistent PostgreSQL connection manager with connection pooling
    """
    
    def __init__(self, max_pool_size: int = 10, pool_timeout: int = 30, query_timeout: int = 30):
        self.engine = None
        self.async_session = None
        self.connection_state = DatabaseConnectionState()
        self.max_pool_size = max_pool_size
        self.pool_timeout = pool_timeout
        self.query_timeout = query_timeout
        self.metadata = None
        self.tables_cache = {}
        self._lock = asyncio.Lock()  # For thread-safe operations
        
    async def initialize(self) -> bool:
        """
        Initialize the PostgreSQL connection with connection pooling
        """
        async with self._lock:
            if self.connection_state.engine_created and self.connection_state.is_connected:
                logger.info("✅ PostgreSQL connection already established")
                return True
            try:
                logger.info("🔄 Initializing PostgreSQL fallback connection...")
                
                # Parse Supabase URL to get connection components
                supabase_url = config.SUPABASE_URL
                if not supabase_url:
                    raise ValueError("SUPABASE_URL not configured")
                # Convert HTTP URL to asyncpg format if needed
                db_url = self._convert_supabase_url_to_asyncpg(supabase_url)
                
                print(f"[DB INIT] Using database connection string: {db_url}")
                
                try:
                # Create async engine with connection pooling
                    self.engine = create_async_engine(
                        db_url,
                        # poolclass=QueuePool,
                        pool_size=5,  # Number of connections to maintain
                        max_overflow=self.max_pool_size - 5,  # Additional connections if needed
                        pool_timeout=self.pool_timeout,  # Timeout for getting connection from pool
                        pool_pre_ping=True,  # Verify connections before use
                        pool_recycle=3600,  # Recycle connections every hour
                        echo=False,  # Set to True for SQL debugging
                        query_cache_size=1200,
                        connect_args={
                            "command_timeout": self.query_timeout,
                            "timeout": 10,
                        }
                    )
                except asyncpg.InvalidCatalogNameError as e:
                    logger.error(f"❌ Invalid catalog name: {str(e)}. Please check your database configuration.")
                    return False
                
                try:
                # Create session maker
                    self.async_session = async_sessionmaker(
                        self.engine,
                        class_=AsyncSession,
                        expire_on_commit=False
                    )
                except SQLAlchemyError as e:
                    logger.error(f"❌ Failed to create async session: {str(e)}")
                    return False
                # Test connection
                try:
                    await self._test_connection()
                except Exception as e:
                    logger.error(f"❌ Database connection test failed: {str(e)}")
                    return False

                # Cache table metadata for faster queries
                await self._cache_table_metadata()
                
                self.connection_state.is_connected = True
                self.connection_state.engine_created = True
                self.connection_state.connection_failures = 0
                self.connection_state.last_error = None
                
                logger.info("✅ PostgreSQL fallback system initialized successfully")
                return True
                
            except Exception as e:
                self.connection_state.is_connected = False
                self.connection_state.connection_failures += 1
                self.connection_state.last_error = str(e)
                self.connection_state.last_connection_attempt = datetime.now()
                
                logger.error(f"❌ PostgreSQL initialization failed: {str(e)}")
                return False
    
    
    def _convert_supabase_url_to_asyncpg(self, supabase_url: str) -> str:
        """
        Converts a standard PostgreSQL connection URL to one compatible 
        with SQLAlchemy's asyncpg driver by ensuring the scheme is "postgresql+asyncpg".
        """
        # 1. Validate the input URL to ensure it's not empty.
        if not supabase_url:
            raise ValueError("Input Supabase URL cannot be empty.")
            
        # 2. Check if the URL is already in the correct format. If so, do nothing.
        if supabase_url.startswith("postgresql+asyncpg://"):
            return supabase_url
            
        # 3. Check if it's a standard PostgreSQL URL that needs modification.
        if supabase_url.startswith("postgresql://"):
            # Replace the scheme to add the required "+asyncpg" driver specifier.
            supabase_url = supabase_url.replace("postgresql://", "postgresql+asyncpg://", 1)
            print(f"🔄 Converted Supabase URL to asyncpg format: {supabase_url}")
            return supabase_url

        # 4. If the URL format is unknown, raise an error.
        raise ValueError(f"Invalid URL format. Expected 'postgresql://...' but got '{supabase_url}'.")
    
    async def _test_connection(self):
        """Test the database connection"""
        async with self.engine.begin() as conn:
            result = await conn.execute(text("SELECT 1"))
            result.fetchone()
            logger.info("✅ Database connection test successful")
    
    async def _cache_table_metadata(self):
        """Cache table metadata for faster query building"""
        try:
            async with self.engine.begin() as conn:
                # Get table information
                self.metadata = MetaData()
                await conn.run_sync(self.metadata.reflect)
                
                # Cache table names and basic structure
                self.tables_cache = {
                    "app_relevant_data": {
                        "columns": [
                            "politician_id", "politician_name", "chamber", "report_type",
                            "filed_date", "transaction_date", "owner", "ticker", "asset_name", 
                            "asset_type", "transaction_type", "starting_amount", "ending_amount"
                        ]
                    },
                    "v_financial_summary_enhanced": {
                        "columns": [
                            "politician_name", "politician_status", "state", "district", "chamber",
                            "filing_type", "filing_year", "filed_date", "filer_name", "transaction_date",
                            "notification_date", "owner", "ticker", "asset_name", "asset_type",
                            "transaction_type", "starting_amount", "ending_amount", "transaction_description"
                        ]
                    }
                }
                
                logger.info("✅ Table metadata cached successfully")
                
        except Exception as e:
            logger.warning(f"⚠️ Failed to cache table metadata: {str(e)}")
    
    async def execute_query(self, query: str, parameters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Execute a SQL query with proper error handling and connection management
        """
        
        print(f"🔄 Executing query: {query} with parameters: {parameters}")
        
        if not self.connection_state.is_connected:
            # Attempt to reconnect
            if not await self.initialize():
                return {
                    "success": False,
                    "error": "Database connection not available",
                    "data": [],
                    "row_count": 0
                }
        
        try:
            async with self.async_session() as session:
                # Execute query with timeout
                result = await asyncio.wait_for(
                    session.execute(text(query), parameters or {}),
                    timeout=self.query_timeout
                )
                
                # Fetch results
                rows = result.fetchall()
                
                # Convert to list of dictionaries
                if rows:
                    columns = list(result.keys())
                    data = [dict(zip(columns, row)) for row in rows]
                else:
                    data = []
                
                # Commit the session (though SELECT queries don't need it)
                await session.commit()
                
                print(f"Data fetched: {data[:5]}... (total {len(data)} rows)")
                
                return {
                    "success": True,
                    "data": data,
                    "row_count": len(data),
                    "columns": list(result.keys()) if rows else [],
                    "query": query,
                    "execution_time_ms": 0  # You can add timing if needed
                }
                
        except asyncio.TimeoutError:
            logger.error(f"⏰ Query timeout after {self.query_timeout} seconds")
            return {
                "success": False,
                "error": f"Query timeout after {self.query_timeout} seconds",
                "data": [],
                "row_count": 0
            }
            
        except (SQLAlchemyError, OperationalError, SQLTimeoutError) as e:
            logger.error(f"❌ Database error: {str(e)}")
            
            # Mark connection as failed if it's a connection issue
            if "connection" in str(e).lower() or "timeout" in str(e).lower():
                self.connection_state.is_connected = False
                self.connection_state.connection_failures += 1
                
            return {
                "success": False,
                "error": f"Database error: {str(e)}",
                "data": [],
                "row_count": 0
            }
            
        except Exception as e:
            logger.error(f"❌ Unexpected error: {str(e)}")
            return {
                "success": False,
                "error": f"Unexpected error: {str(e)}",
                "data": [],
                "row_count": 0
            }
    
    async def health_check(self) -> Dict[str, Any]:
        """Check database connection health"""
        try:
            result = await self.execute_query("SELECT 1 as health_check")
            if result["success"]:
                return {
                    "status": "healthy",
                    "connected": True,
                    "pool_size": self.engine.pool.size() if self.engine else 0,
                    "pool_checked_out": self.engine.pool.checkedout() if self.engine else 0,
                    "connection_failures": self.connection_state.connection_failures,
                    "last_error": self.connection_state.last_error
                }
            else:
                return {
                    "status": "unhealthy",
                    "connected": False,
                    "error": result["error"],
                    "connection_failures": self.connection_state.connection_failures
                }
        except Exception as e:
            return {
                "status": "error",
                "connected": False,
                "error": str(e),
                "connection_failures": self.connection_state.connection_failures
            }
    
    async def get_table_info(self, table_name: str) -> Dict[str, Any]:
        """Get table information"""
        if table_name in self.tables_cache:
            return {
                "success": True,
                "table_name": table_name,
                "columns": self.tables_cache[table_name]["columns"]
            }
        
        # If not cached, query the database
        try:
            query = """
            SELECT column_name, data_type, is_nullable
            FROM information_schema.columns 
            WHERE table_name = :table_name
            ORDER BY ordinal_position;
            """
            result = await self.execute_query(query, {"table_name": table_name})
            
            if result["success"]:
                return {
                    "success": True,
                    "table_name": table_name,
                    "columns": [row["column_name"] for row in result["data"]],
                    "schema": result["data"]
                }
            else:
                return {"success": False, "error": result["error"]}
                
        except Exception as e:
            return {"success": False, "error": str(e)}
    
    async def cleanup(self):
        """Clean up database connections"""
        async with self._lock:
            if self.engine:
                await self.engine.dispose()
                self.connection_state.is_connected = False
                self.connection_state.engine_created = False
                logger.info("✅ PostgreSQL connections cleaned up")

# Global instance
postgresql_fallback = PostgreSQLFallbackManager()

# Function tools for the fallback agent
@function_tool 
async def execute_sql_query(request: SQLQueryRequest) -> SQLQueryResponse:
    """
    Execute a SQL query using the PostgreSQL fallback system
    """
    try:
        result = await postgresql_fallback.execute_query(request.query)
        
        return SQLQueryResponse(
            success=result["success"],
            data=result["data"],
            row_count=result["row_count"],
            columns=result.get("columns", []),
            query=request.query,
            execution_time_ms=result.get("execution_time_ms", 0),
            error=result.get("error")
        )
    except Exception as e:
        return SQLQueryResponse(
            success=False,
            data=[],
            row_count=0,
            columns=[],
            query=request.query,
            execution_time_ms=0,
            error=str(e)
        )

@function_tool
async def get_database_health() -> Dict[str, Any]:
    """
    Get database connection health status
    """
    return await postgresql_fallback.health_check()

@function_tool
async def get_table_schema(table_name: str) -> Dict[str, Any]:
    """
    Get table schema information
    """
    return await postgresql_fallback.get_table_info(table_name)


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
    

def set_mcp_enabled(enabled: bool):
    """Enable or disable MCP usage."""
    global use_mcp, mcp_server
    use_mcp = enabled
    if not enabled and mcp_server:
        asyncio.create_task(cleanup_mcp_server())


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

# Updated database agent with fallback capability
async def get_database_agent_with_fallback():
    """
    Get database agent with MCP and PostgreSQL fallback
    """
    mcp_instance = await get_mcp_server()
    
    # Try MCP first
    if mcp_instance and await check_mcp_tools(mcp_instance):
        print("✅ Using MCP server for database queries")
        return Agent[FinanceContext](
            name="DatabaseAgent",
            instructions="""
            # Political Trading Financial Analyst Assistant - MCP Mode
            MUST QUERY DATABASE ALWAYS.
                
                USE TOOLS ALWAYS
                
                RESPONSE WITH THE DATA FETCHED FROM THE DATABASE IN A FORMATED MANNER

                **Available Tools**:
                - execute_sql_query: Execute SQL queries directly
                - get_database_health: Check connection health
                - get_table_schema: Get table information
                
                **Database Schema & Data Sources**:
                
                # View Structures with Data Types

                DATA SOURCE 1:
                ## v_financial_summary_enhanced
                - politician_name: `text`
                - name_as_disclosure: `character varying(255)`
                - politician_status: `character varying(255)`
                - state: `character varying(255)`
                - district: `character varying(255)`
                - chamber: `text`
                - filing_type: `character varying(255)`
                - filing_year: `character varying(255)`
                - filed_date: `timestamp with time zone`
                - filer_name: `character varying(255)`
                - transaction_date: `date`
                - notification_date: `date`
                - owner: `character varying(255)`
                - ticker: `character varying(255)`
                - asset_name: `text`
                - asset_type: `character varying(255)`
                - transaction_type: `text`
                - original_amount: `character varying(255)`
                - starting_amount: `text`
                - ending_amount: `text`
                - capital_gain_over_200: `text`
                - transaction_description: `text`
                - transaction_category: `text`
                - transaction_units: `integer`
                - financial_institution: `text`
                - record_created_at: `timestamp with time zone`
                - record_updated_at: `timestamp with time zone`

                DATA SOURCE 2:
                ## app_relevant_data
                - politician_id: `bigint`
                - politician_name: `character varying(255)`
                - report_id: `bigint`
                - chamber: `character varying(255)`
                - report_type: `character varying(255)`
                - report_url: `character varying(255)`
                - filed_date: `timestamp with time zone`
                - is_report_scraped: `boolean`
                - transaction_id: `bigint`
                - transaction_date: `date`
                - owner: `character varying(255)`
                - ticker: `character varying(255)`
                - asset_name: `text`
                - asset_type: `character varying(255)`
                - transaction_type: `character varying(255)`
                - starting_amount: `character varying(255)`
                - ending_amount: `character varying(255)`

                **QUERY PROTOCOL**:
                1. Always query both data sources (app_relevant_data AND v_financial_summary_enhanced)
                2. Use execute_sql_query tool for each query
                3. Try multiple search variations if first query returns no results
                4. For v_financial_summary_enhanced, remember to CAST amount fields: CAST(starting_amount AS NUMERIC)

                **Example Usage**:
                ```python
                # Query Senate data
                senate_query = SQLQueryRequest(
                    query="SELECT politician_name, asset_name, transaction_type, starting_amount, ending_amount FROM app_relevant_data WHERE politician_name ILIKE '%Pelosi%' ORDER BY transaction_date DESC LIMIT 10"
                )
                senate_result = await execute_sql_query(senate_query)

                # Query House data  
                house_query = SQLQueryRequest(
                    query="SELECT politician_name, asset_name, transaction_type, CAST(starting_amount AS NUMERIC) as starting_amount FROM v_financial_summary_enhanced WHERE politician_name ILIKE '%Pelosi%' ORDER BY transaction_date DESC LIMIT 10"
                )
                house_result = await execute_sql_query(house_query)
                ```
            """,
            mcp_servers=[mcp_instance],
            tools=[get_current_date],
            model=config.DEFAULT_MODEL,
            # model_settings=ModelSettings(
            #     tool_choice="mcp_instance",
            # )
        )
    else:
        # Initialize PostgreSQL fallback
        print("🔄 MCP not available, initializing PostgreSQL fallback...")
        fallback_ready = await postgresql_fallback.initialize()
        
        if fallback_ready:
            print("✅ Using PostgreSQL fallback for database queries")
            return Agent[FinanceContext](
                name="DatabaseAgent",
                instructions="""
                # Political Trading Financial Analyst Assistant

                MUST QUERY DATABASE ALWAYS.
                
                USE TOOLS ALWAYS

                RESPONSE WITH THE DATA FETCHED FROM THE DATABASE IN A FORMATTED MANNER

                **Available Tools**:
                - execute_sql_query: Execute SQL queries directly
                - get_database_health: Check connection health
                - get_table_schema: Get table information
                
                **Database Schema & Data Sources**:
                
                # View Structures with Data Types

                DATA SOURCE 1:
                ## v_financial_summary_enhanced
                - politician_name: `text`
                - name_as_disclosure: `character varying(255)`
                - politician_status: `character varying(255)`
                - state: `character varying(255)`
                - district: `character varying(255)`
                - chamber: `text`
                - filing_type: `character varying(255)`
                - filing_year: `character varying(255)`
                - filed_date: `timestamp with time zone`
                - filer_name: `character varying(255)`
                - transaction_date: `date`
                - notification_date: `date`
                - owner: `character varying(255)`
                - ticker: `character varying(255)`
                - asset_name: `text`
                - asset_type: `character varying(255)`
                - transaction_type: `text`
                - original_amount: `character varying(255)`
                - starting_amount: `text`
                - ending_amount: `text`
                - capital_gain_over_200: `text`
                - transaction_description: `text`
                - transaction_category: `text`
                - transaction_units: `integer`
                - financial_institution: `text`
                - record_created_at: `timestamp with time zone`
                - record_updated_at: `timestamp with time zone`

                DATA SOURCE 2:
                ## app_relevant_data
                - politician_id: `bigint`
                - politician_name: `character varying(255)`
                - report_id: `bigint`
                - chamber: `character varying(255)`
                - report_type: `character varying(255)`
                - report_url: `character varying(255)`
                - filed_date: `timestamp with time zone`
                - is_report_scraped: `boolean`
                - transaction_id: `bigint`
                - transaction_date: `date`
                - owner: `character varying(255)`
                - ticker: `character varying(255)`
                - asset_name: `text`
                - asset_type: `character varying(255)`
                - transaction_type: `character varying(255)`
                - starting_amount: `character varying(255)`
                - ending_amount: `character varying(255)`

                **QUERY PROTOCOL**:
                1. Always query both data sources (app_relevant_data AND v_financial_summary_enhanced)
                2. Use execute_sql_query tool for each query
                3. Try multiple search variations if first query returns no results
                4. For v_financial_summary_enhanced, remember to CAST amount fields: CAST(starting_amount AS NUMERIC)

                **Example Usage**:
                ```python
                # Query Senate data
                senate_query = SQLQueryRequest(
                    query="SELECT politician_name, asset_name, transaction_type, starting_amount, ending_amount FROM app_relevant_data WHERE politician_name ILIKE '%Pelosi%' ORDER BY transaction_date DESC LIMIT 10"
                )
                senate_result = await execute_sql_query(senate_query)

                # Query House data  
                house_query = SQLQueryRequest(
                    query="SELECT politician_name, asset_name, transaction_type, CAST(starting_amount AS NUMERIC) as starting_amount FROM v_financial_summary_enhanced WHERE politician_name ILIKE '%Pelosi%' ORDER BY transaction_date DESC LIMIT 10"
                )
                house_result = await execute_sql_query(house_query)
                ```
                """,
                tools=[execute_sql_query, get_current_date],
                model=config.DEFAULT_MODEL,
                model_settings=ModelSettings(
                tool_choice="required"
            )
            )
        else:
            print("❌ Both MCP and PostgreSQL fallback failed")
            return Agent[FinanceContext](
                name="DatabaseAgent",
                instructions="""
                Both primary (MCP) and fallback (PostgreSQL) database connections are unavailable.
                
                Please respond with: "I apologize, but the financial database is currently unavailable. 
                Both the primary and backup database connections are experiencing issues. 
                Please try your query again in a few minutes."
                """,
                tools=[get_current_date],
                model=config.DEFAULT_MODEL,
            )

# Integration with existing system
async def get_database_agent():
    """Updated version of get_database_agent with fallback"""
    return await get_database_agent_with_fallback()

# Health check endpoint for monitoring
async def database_system_health() -> Dict[str, Any]:
    """
    Comprehensive health check for both MCP and PostgreSQL systems
    """
    health_status = {
        "timestamp": datetime.now().isoformat(),
        "mcp_status": "unknown",
        "postgresql_status": "unknown",
        "recommended_mode": "unknown"
    }
    
    # Check MCP
    try:
        mcp_instance = await get_mcp_server()
        if mcp_instance and await check_mcp_tools(mcp_instance):
            health_status["mcp_status"] = "healthy"
        else:
            health_status["mcp_status"] = "unavailable"
    except Exception as e:
        health_status["mcp_status"] = f"error: {str(e)}"
    
    # Check PostgreSQL
    pg_health = await postgresql_fallback.health_check()
    health_status["postgresql_status"] = pg_health["status"]
    health_status["postgresql_details"] = pg_health
    
    # Recommend mode
    if health_status["mcp_status"] == "healthy":
        health_status["recommended_mode"] = "mcp"
    elif health_status["postgresql_status"] == "healthy":
        health_status["recommended_mode"] = "postgresql_fallback"
    else:
        health_status["recommended_mode"] = "none_available"
    
    return health_status