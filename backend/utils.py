"""
Utilities and helper functions for the Finance Agent System.
"""

import json
import csv
import logging
from typing import Dict, Any, List
from datetime import datetime, timedelta
import re

# Import schemas for ToolCallTracker
from schemas import WebsiteVisit, SQLQuery

logger = logging.getLogger(__name__)

class FinanceDataProcessor:
    """Utility class for processing financial data."""
    
    @staticmethod
    def format_currency(amount: float, currency: str = "USD") -> str:
        """Format amount as currency string."""
        if currency == "USD":
            return f"${amount:,.2f}"
        return f"{amount:,.2f} {currency}"
    
    @staticmethod
    def calculate_percentage_change(old_value: float, new_value: float) -> float:
        """Calculate percentage change between two values."""
        if old_value == 0:
            return 0.0
        return ((new_value - old_value) / old_value) * 100
    
    @staticmethod
    def extract_stock_symbols(text: str) -> List[str]:
        """Extract stock symbols from text (assumes symbols are uppercase, 1-5 chars)."""
        # Pattern for stock symbols (uppercase letters, 1-5 characters)
        pattern = r'\b[A-Z]{1,5}\b'
        symbols = re.findall(pattern, text)
        
        # Filter out common English words that might match the pattern
        common_words = {'THE', 'AND', 'FOR', 'ARE', 'BUT', 'NOT', 'YOU', 'ALL', 'CAN', 'HAS', 'HER', 'WAS', 'ONE', 'OUR', 'OUT', 'DAY', 'HAD', 'HIS', 'HOW', 'ITS', 'NEW', 'NOW', 'OLD', 'SEE', 'TWO', 'WHO', 'BOY', 'DID', 'GET', 'HIM', 'HIS', 'HOW', 'ITS', 'LET', 'NEW', 'NOW', 'OLD', 'PUT', 'SAY', 'SHE', 'TOO', 'USE'}
        
        return [symbol for symbol in symbols if symbol not in common_words]
    
    @staticmethod
    def parse_time_period(text: str) -> Dict[str, Any]:
        """Parse time period expressions from natural language."""
        text_lower = text.lower()
        
        # Common time period patterns
        patterns = {
            r'last (\d+) days?': lambda m: {'days': int(m.group(1))},
            r'past (\d+) days?': lambda m: {'days': int(m.group(1))},
            r'last (\d+) weeks?': lambda m: {'days': int(m.group(1)) * 7},
            r'past (\d+) weeks?': lambda m: {'days': int(m.group(1)) * 7},
            r'last (\d+) months?': lambda m: {'months': int(m.group(1))},
            r'past (\d+) months?': lambda m: {'months': int(m.group(1))},
            r'last quarter': lambda m: {'months': 3},
            r'this quarter': lambda m: {'months': 3},
            r'last year': lambda m: {'months': 12},
            r'this year': lambda m: {'days': (datetime.now() - datetime(datetime.now().year, 1, 1)).days},
            r'ytd|year to date': lambda m: {'days': (datetime.now() - datetime(datetime.now().year, 1, 1)).days},
        }
        
        for pattern, extractor in patterns.items():
            match = re.search(pattern, text_lower)
            if match:
                return extractor(match)
        
        # Default to 30 days if no period specified
        return {'days': 30}

class ReportFormatter:
    """Utility class for formatting financial reports."""
    
    @staticmethod
    def format_financial_summary(data: Dict[str, Any]) -> str:
        """Format financial data into a readable summary."""
        summary_parts = []
        
        if 'total_revenue' in data:
            revenue = FinanceDataProcessor.format_currency(data['total_revenue'])
            summary_parts.append(f"Total Revenue: {revenue}")
        
        if 'total_expenses' in data:
            expenses = FinanceDataProcessor.format_currency(data['total_expenses'])
            summary_parts.append(f"Total Expenses: {expenses}")
        
        if 'total_profit' in data:
            profit = FinanceDataProcessor.format_currency(data['total_profit'])
            summary_parts.append(f"Net Profit: {profit}")
        
        return " | ".join(summary_parts)
    
    @staticmethod
    def format_portfolio_summary(portfolio_data: List[Dict[str, Any]]) -> str:
        """Format portfolio data into a readable summary."""
        if not portfolio_data:
            return "No portfolio data available"
        
        total_value = sum(holding.get('current_price', 0) * holding.get('shares', 0) for holding in portfolio_data)
        total_pnl = sum(holding.get('unrealized_pnl', 0) for holding in portfolio_data)
        
        summary = f"Portfolio Summary: Total Value: {FinanceDataProcessor.format_currency(total_value)}, "
        summary += f"Unrealized P&L: {FinanceDataProcessor.format_currency(total_pnl)}"
        
        # Top performers
        if len(portfolio_data) > 0:
            top_performer = max(portfolio_data, key=lambda x: x.get('unrealized_pnl', 0))
            summary += f" | Top Performer: {top_performer.get('symbol', 'N/A')}"
        
        return summary
    
    @staticmethod
    def create_markdown_report(title: str, sections: List[Dict[str, str]]) -> str:
        """Create a formatted markdown report."""
        report = f"# {title}\n\n"
        report += f"*Generated on {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*\n\n"
        
        for section in sections:
            report += f"## {section.get('title', 'Section')}\n\n"
            report += f"{section.get('content', '')}\n\n"
        
        return report

class SessionManager:
    """Utility class for managing user sessions and conversation state."""
    
    @staticmethod
    def generate_session_id(prefix: str = "session") -> str:
        """Generate a unique session ID."""
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        return f"{prefix}_{timestamp}"
    
    @staticmethod
    def is_valid_session_id(session_id: str) -> bool:
        """Validate session ID format."""
        pattern = r'^[a-zA-Z0-9_-]+$'
        return bool(re.match(pattern, session_id)) and len(session_id) <= 100

class ConfigValidator:
    """Utility class for validating configuration."""
    
    @staticmethod
    def validate_database_config(config: Dict[str, Any]) -> List[str]:
        """Validate database configuration and return list of issues."""
        issues = []
        
        required_fields = ['host', 'port', 'database', 'user', 'password']
        for field in required_fields:
            if not config.get(field):
                issues.append(f"Missing required database field: {field}")
        
        if config.get('port'):
            try:
                port = int(config['port'])
                if port < 1 or port > 65535:
                    issues.append("Database port must be between 1 and 65535")
            except ValueError:
                issues.append("Database port must be a valid integer")
        
        return issues
    
    @staticmethod
    def validate_api_keys(api_keys: Dict[str, str]) -> List[str]:
        """Validate API keys and return list of issues."""
        issues = []
        
        required_keys = ['OPENAI_API_KEY', 'FIRECRAWL_API_KEY']
        for key in required_keys:
            if not api_keys.get(key):
                issues.append(f"Missing required API key: {key}")
            elif len(api_keys[key]) < 10:
                issues.append(f"API key {key} appears to be too short")
        
        return issues

def setup_logging(level: str = "INFO", log_file: str = None):
    """Setup logging configuration."""
    log_level = getattr(logging, level.upper(), logging.INFO)
    
    handlers = [logging.StreamHandler()]
    if log_file:
        handlers.append(logging.FileHandler(log_file))
    
    logging.basicConfig(
        level=log_level,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=handlers
    )
    
    # Reduce noise from external libraries
    logging.getLogger('urllib3').setLevel(logging.WARNING)
    logging.getLogger('requests').setLevel(logging.WARNING)

def export_conversation_history(session_data: List[Dict[str, Any]], format_type: str = "json") -> str:
    """Export conversation history in specified format."""
    if format_type.lower() == "json":
        return json.dumps(session_data, indent=2, default=str)
    
    elif format_type.lower() == "csv":
        if not session_data:
            return ""
        
        output = []
        fieldnames = session_data[0].keys()
        
        # Create CSV string
        import io
        output_io = io.StringIO()
        writer = csv.DictWriter(output_io, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(session_data)
        
        return output_io.getvalue()
    
    else:
        raise ValueError(f"Unsupported export format: {format_type}")

# Common regex patterns for financial data extraction
FINANCIAL_PATTERNS = {
    'currency': r'\$[\d,]+\.?\d*',
    'percentage': r'\d+\.?\d*%',
    'stock_symbol': r'\b[A-Z]{1,5}\b',
    'date': r'\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{4}',
    'number': r'\d{1,3}(?:,\d{3})*(?:\.\d{2})?'
}


class ToolCallTracker:
    """Tracks tool calls for execution analytics with detailed website and SQL tracking"""
    
    def __init__(self):
        self.active_tools = {}
        self.completed_tools = []
        self.agents = []
        print(f"📊 [TRACKER-INIT] ToolCallTracker initialized")
    
    def add_handoff(self, from_agent: str, to_agent: str, reasoning: str = ""):
        """Track agent handoff"""
        print(f"🔀 [TRACKER-HANDOFF] {from_agent} -> {to_agent}")
        if reasoning:
            print(f"💭 [TRACKER-REASONING] {reasoning}")
        if to_agent not in self.agents:
            self.agents.append(to_agent)
            print(f"🤖 [TRACKER-AGENTS] Agent list: {self.agents}")
    
    def add_tool_call(self, agent: str, tool_call):
        """Track tool call start"""
        print(f"🛠️ [TRACKER-TOOL] Starting {tool_call.tool_name} (ID: {tool_call.id})")
        tool_call.status = "running"
        self.active_tools[tool_call.id] = tool_call
        print(f"📊 [TRACKER-ACTIVE] Active tools: {len(self.active_tools)}")
    
    def add_website_visit(self, tool_id: str, url: str, title: str = None, content_length: int = None):
        """Add a website visit to a tool call"""
        if tool_id in self.active_tools:
            print(f"🌐 [TRACKER-WEB] Tool {tool_id} visited: {url[:60]}{'...' if len(url) > 60 else ''}")
            if title:
                print(f"📄 [TRACKER-WEB] Title: {title[:60]}{'...' if len(title) > 60 else ''}")
            if content_length:
                print(f"📏 [TRACKER-WEB] Content: {content_length} chars")
            
            website_visit = WebsiteVisit(
                url=url,
                title=title,
                content_length=content_length,
                timestamp=datetime.now().isoformat()
            )
            self.active_tools[tool_id].websites_visited.append(website_visit)
            print(f"🌐 [TRACKER-WEB] Total websites visited by this tool: {len(self.active_tools[tool_id].websites_visited)}")
    
    def add_sql_query(self, tool_id: str, query: str, execution_time_ms: int = None, rows_returned: int = None):
        """Add an SQL query to a tool call"""
        if tool_id in self.active_tools:
            print(f"🗄️ [TRACKER-SQL] Tool {tool_id} executed SQL query")
            print(f"📝 [TRACKER-SQL] Query: {query[:100]}{'...' if len(query) > 100 else ''}")
            if execution_time_ms is not None:
                print(f"⏱️ [TRACKER-SQL] Execution time: {execution_time_ms}ms")
            if rows_returned is not None:
                print(f"📊 [TRACKER-SQL] Rows returned: {rows_returned}")
            
            sql_query = SQLQuery(
                query=query,
                execution_time_ms=execution_time_ms,
                rows_returned=rows_returned,
                timestamp=datetime.now().isoformat()
            )
            self.active_tools[tool_id].sql_queries.append(sql_query)
            print(f"🗄️ [TRACKER-SQL] Total SQL queries by this tool: {len(self.active_tools[tool_id].sql_queries)}")
    
    def complete_tool_call(self, tool_id: str, result: any, execution_time_ms: int = None):
        """Track tool call completion"""
        if tool_id in self.active_tools:
            tool_call = self.active_tools[tool_id]
            print(f"✅ [TRACKER-COMPLETE] Tool {tool_call.tool_name} completed (ID: {tool_id})")
            if execution_time_ms:
                print(f"⏱️ [TRACKER-COMPLETE] Total execution time: {execution_time_ms}ms")
            
            tool_call.status = "completed"
            tool_call.result = result
            tool_call.execution_time_ms = execution_time_ms
            self.completed_tools.append(tool_call)
            del self.active_tools[tool_id]
            
            print(f"📊 [TRACKER-STATS] Active: {len(self.active_tools)}, Completed: {len(self.completed_tools)}")
