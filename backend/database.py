"""
Database operations for the finance agent system.
Handles PostgreSQL connections via MCP (Model Context Protocol).
"""

import asyncio
from typing import List, Dict, Any, Optional
import logging
from collections import defaultdict
from config import DB_CONFIG
from dataclasses import dataclass
from mcp.client import stdio

logger = logging.getLogger(__name__)

@dataclass
class TableStructure:
    table_name: str
    columns: List[Dict[str, Any]]

class DatabaseManager:
    def __init__(self):
        self.mcp = None
        self._initialize_mcp()
        self.name = "FinancialDatabaseServer"
    
    def _initialize_mcp(self):
        """Initialize the MCP server connection."""
        try:
            # Build PostgreSQL connection URL
            postgres_url = f"postgresql://{DB_CONFIG['user']}:{DB_CONFIG['password']}@{DB_CONFIG['host']}:{DB_CONFIG['port']}/{DB_CONFIG['database']}"
            
            logger.info(f"Initializing MCP with PostgreSQL URL: postgresql://{DB_CONFIG['user']}:***@{DB_CONFIG['host']}:{DB_CONFIG['port']}/{DB_CONFIG['database']}")
            
            # Store connection parameters for later use
            self.postgres_url = postgres_url
            self.mcp = None  # Will be initialized in _ensure_mcp_connected
            
            logger.info("MCP server parameters initialized")
            
        except Exception as e:
            logger.error(f"Failed to initialize MCP server: {e}")
            raise
    
    async def _ensure_mcp_connected(self):
        """Ensure MCP connection is established."""
        if self.mcp is None:
            # Create stdio server parameters
            server_params = stdio.StdioServerParameters(
                command="npx",
                args=["-y", "@modelcontextprotocol/server-postgres", self.postgres_url]
            )
            
            # Use async context manager to create the client
            self.mcp = stdio.stdio_client(server_params)
            await self.mcp.__aenter__()
            logger.info("MCP server connection established")
    
    async def close(self):
        """Close MCP connection."""
        if self.mcp:
            try:
                await self.mcp.__aexit__(None, None, None)
                logger.info("MCP server connection closed")
                self.mcp = None
            except Exception as e:
                logger.error(f"Error closing MCP connection: {e}")
    
    async def execute_query(self, query: str, params: Optional[tuple] = None) -> List[Dict[str, Any]]:
        """Execute a query and return results using MCP."""
        try:
            await self._ensure_mcp_connected()
            
            logger.debug(f"Executing query via MCP: {query[:200]}...")
            if params:
                logger.debug(f"Query params: {params}")
            
            # Use MCP to execute the query
            # For parameterized queries, we need to format them properly
            if params:
                # Convert tuple params to list for easier handling
                param_list = list(params)
                formatted_query = query
                
                # Simple parameter substitution for MCP
                # Note: In production, you might want more sophisticated parameter handling
                for i, param in enumerate(param_list):
                    if isinstance(param, str):
                        formatted_query = formatted_query.replace(f'${i+1}', f"'{param}'")
                    else:
                        formatted_query = formatted_query.replace(f'${i+1}', str(param))
                
                # Also handle %s style parameters
                try:
                    formatted_query = query % params
                except:
                    # If % formatting fails, use the query as-is
                    formatted_query = query
            else:
                formatted_query = query
            
            # Call MCP query tool
            result = await self.mcp.call_tool("query", {"sql": formatted_query})
            
            if result and hasattr(result, 'content'):
                # Parse MCP result
                if isinstance(result.content, list) and len(result.content) > 0:
                    content = result.content[0]
                    if hasattr(content, 'text'):
                        # MCP returns results as text, we need to parse it
                        import json
                        try:
                            data = json.loads(content.text)
                            if isinstance(data, list):
                                logger.debug(f"Query returned {len(data)} rows via MCP")
                                return data
                            else:
                                logger.debug("Query executed successfully via MCP (no return data)")
                                return []
                        except json.JSONDecodeError:
                            # If not JSON, try to parse as plain text result
                            logger.debug("Query executed successfully via MCP (non-JSON result)")
                            return []
                
            logger.debug("Query executed successfully via MCP (empty result)")
            return []
                    
        except Exception as e:
            logger.error(f"MCP database query error: {e}")
            logger.error(f"Query that failed: {query[:500]}...")
            logger.error(f"Params: {params}")
            logger.error(f"Error type: {type(e).__name__}")
            logger.error(f"Error args: {e.args}")
            raise Exception(f"Database error: {str(e)}")
    
    async def get_postgres_schema(self) -> Dict[str, List[Dict[str, Any]]]:
        """
        Get the PostgreSQL database schema.

        Returns:
            dict: A dictionary representation of the database schema.
        """
        schema = defaultdict(list)
        query = """
        SELECT
            table_name,
            column_name,
            data_type,
            is_nullable
        FROM
            information_schema.columns
        WHERE
            table_schema = 'public'
        ORDER BY
            table_name,
            ordinal_position
        """
        
        try:
            results = await self.execute_query(query)
            
            for row in results:
                table_name = row['table_name']
                schema[table_name].append({
                    "column_name": row['column_name'],
                    "data_type": row['data_type'],
                    "is_nullable": row['is_nullable']
                })
            
            logger.info(f"Retrieved schema for {len(schema)} tables")
            return dict(schema)
            
        except Exception as e:
            logger.error(f"Failed to retrieve database schema: {e}")
            return {}
        
    # Get specific table structures
    async def get_table_structure(self, table_name: str) -> TableStructure:
        """Get the structure of a specific table."""
        query = """
        SELECT
            column_name,
            data_type,
            is_nullable
        FROM
            information_schema.columns
        WHERE
            table_name = %s
        ORDER BY
            ordinal_position
        """
        try:
            columns = await self.execute_query(query, (table_name,))
            logger.debug(f"Retrieved {len(columns)} columns for table {table_name}")
            return TableStructure(table_name=table_name, columns=columns)
        except Exception as e:
            logger.error(f"Failed to get table structure for {table_name}: {e}")
            return TableStructure(table_name=table_name, columns=[])

    async def get_views_structure_via_database(self) -> Dict[str, List[Dict[str, Any]]]:
        """
        Get the structure of all views in the database.

        Returns:
            dict: A dictionary with view names as keys and their column structures as values.
        """
        query = """
        SELECT
            table_name,
            column_name,
            data_type,
            is_nullable
        FROM
            information_schema.columns
        WHERE
            table_schema = 'public' AND table_name IN (
                SELECT table_name FROM information_schema.views WHERE table_schema = 'public'
            )
        ORDER BY
            table_name, ordinal_position
        """
        
        try:
            results = await self.execute_query(query)
            views_structure = defaultdict(list)
            
            for row in results:
                views_structure[row['table_name']].append({
                    "column_name": row['column_name'],
                    "data_type": row['data_type'],
                    "is_nullable": row['is_nullable']
                })
            
            logger.info(f"Retrieved structure for {len(views_structure)} views")
            return dict(views_structure)
            
        except Exception as e:
            logger.error(f"Failed to retrieve views structure: {e}")
            return {}
        
    async def views_structure_hardcoded(self) -> Dict[str, List[Dict[str, Any]]]:
        """
        Hardcoded structure of views.
        """
        return {
            "v_web_scrape_transactions": {
                """
                CREATE VIEW public.v_web_scrape_transactions AS
                    SELECT 
                    r.id as report_id,
                    r.filer_name,
                    r.office,
                    r.filing_year,
                    r.filing_type,
                    r.pdf_file,
                    t.id as transaction_id,
                    t.transaction_id as external_transaction_id,
                    t.owner,
                    t.asset_name,
                    t.asset_type,
                    t.ticker,
                    t.transaction_type,
                    t.date as transaction_date,
                    t.notification_date,
                    t.amount,
                    t.cap_gain_gt_200,
                    t.description,
                    t.filing_status,
                    f.id as filer_id,
                    f.name as filer_display_name,
                    f.name_as_disclosure,
                    f.status,
                    f.state_or_district
                    FROM web_scrape_transaction t
                    JOIN web_scrape_report r ON t.record_id = r.id
                    LEFT JOIN web_scrape_filer_records fr ON r.id = fr.report_id
                    LEFT JOIN web_scrape_filer f ON fr.filer_id = f.id;
                """
            },
            "v_financial_summary": {
                """
                create view
                    public.v_financial_summary as
                    select
                    t.id as transaction_id,
                    p.name as politician_name,
                    r.id as report_id,
                    r.report_type,
                    r.report_url,
                    r.filed_date,
                    r.chamber,
                    t.transaction_date,
                    t.owner,
                    t.ticker,
                    t.asset_name,
                    t.asset_type,
                    t.transaction_type,
                    t.starting_amount,
                    t.ending_amount
                    from
                    app_transaction t
                    join app_politician p on t.politician_id = p.id
                    join app_report r on t.report_id = r.id;
                """
            },
        }
    
    async def check_database_status(self) -> Dict[str, Any]:
        """Check database status and available tables/views."""
        try:
            # Check tables
            tables_query = """
            SELECT table_name, table_type 
            FROM information_schema.tables 
            WHERE table_schema = 'public'
            ORDER BY table_name
            """
            tables = await self.execute_query(tables_query)
            
            # Check views specifically
            views_query = """
            SELECT table_name as view_name
            FROM information_schema.views 
            WHERE table_schema = 'public'
            ORDER BY table_name
            """
            views = await self.execute_query(views_query)
            
            # Check if our expected views exist
            expected_views = ['v_web_scrape_transactions', 'v_financial_summary']
            existing_views = [v['view_name'] for v in views]
            missing_views = [v for v in expected_views if v not in existing_views]
            
            status = {
                "connected": True,
                "total_tables": len([t for t in tables if t['table_type'] == 'BASE TABLE']),
                "total_views": len(views),
                "available_tables": [t['table_name'] for t in tables if t['table_type'] == 'BASE TABLE'],
                "available_views": existing_views,
                "expected_views": expected_views,
                "missing_views": missing_views
            }
            
            logger.info(f"Database status check: {status}")
            return status
            
        except Exception as e:
            logger.error(f"Database status check failed: {e}")
            return {
                "connected": False,
                "error": str(e),
                "total_tables": 0,
                "total_views": 0,
                "available_tables": [],
                "available_views": [],
                "missing_views": ['v_web_scrape_transactions', 'v_financial_summary']
            }

    async def safe_ilike_query(self, table: str, column: str, search_term: str, additional_where: str = "", limit: int = None) -> List[Dict[str, Any]]:
        """
        Perform a case-insensitive search using UPPER() instead of ILIKE to avoid cursor issues.
        
        Args:
            table: Table/view name
            column: Column to search in
            search_term: Term to search for
            additional_where: Additional WHERE conditions
            limit: Optional LIMIT clause
        """
        # Use UPPER() comparison instead of ILIKE for compatibility
        search_term_upper = search_term.upper()
        
        base_query = f"SELECT * FROM {table} WHERE UPPER({column}) LIKE UPPER(%s)"
        
        if additional_where:
            base_query += f" AND {additional_where}"
            
        if limit:
            base_query += f" LIMIT {limit}"
            
        return await self.execute_query(base_query, (f'%{search_term}%',))

    async def test_query_with_debugging(self, query: str, params: Optional[tuple] = None) -> Dict[str, Any]:
        """Test a query with detailed debugging information using MCP."""
        try:
            await self._ensure_mcp_connected()
            
            logger.info(f"Testing query via MCP: {query}")
            logger.info(f"With params: {params}")
            
            # Execute query via MCP
            result = await self.execute_query(query, params)
            
            if result:
                logger.info(f"Query returned {len(result)} rows")
                if result:
                    first_row = result[0]
                    logger.info(f"First row type: {type(first_row)}")
                    logger.info(f"First row: {first_row}")
                    
                    columns = list(first_row.keys()) if isinstance(first_row, dict) else []
                    logger.info(f"Query columns: {columns}")
                
                return {
                    "success": True,
                    "row_count": len(result),
                    "columns": list(result[0].keys()) if result and isinstance(result[0], dict) else [],
                    "first_row_type": str(type(result[0])) if result else None
                }
            else:
                return {"success": True, "row_count": 0, "columns": []}
                    
        except Exception as e:
            logger.error(f"Test query failed: {e}")
            return {
                "success": False,
                "error": str(e),
                "error_type": type(e).__name__
            }

# Global database manager instance
db_manager = None

async def get_db_manager() -> DatabaseManager:
    """Get or create the global database manager instance."""
    global db_manager
    if db_manager is None:
        db_manager = DatabaseManager()
        await db_manager._ensure_mcp_connected()
    return db_manager

async def close_db_manager():
    """Close the global database manager instance."""
    global db_manager
    if db_manager is not None:
        await db_manager.close()
        db_manager = None