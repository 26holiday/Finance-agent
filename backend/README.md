# Finance Agent System

A comprehensive finance agent system built with OpenAI Agents framework that provides intelligent financial analysis by combining internet research and database queries.

## 🏗️ Architecture

The system uses a multi-agent architecture based on the OpenAI Agents framework:

```
User Input → Triage Agent → Finance Agent → [Research Agent + Database Agent] → Report Agent → Final Response
```

### Agent Flow
1. **Triage Agent**: Classifies input as greeting or financial query
2. **Finance Agent**: Main orchestrator for financial queries  
3. **Research Agent**: Web research using Firecrawl API
4. **Database Agent**: PostgreSQL database queries
5. **Report Agent**: Combines research and database results

## ✨ Features

- **Smart Input Classification**: Automatically detects greetings vs. financial queries
- **Multi-Agent Coordination**: Specialized agents work together seamlessly
- **Web Research**: Real-time market data and news via Firecrawl
- **Database Integration**: Queries PostgreSQL for internal financial data
- **Session Management**: Maintains conversation history across sessions
- **Comprehensive Reports**: Combines multiple data sources
- **REST API**: Web API for integration with other systems
- **CLI Interface**: Command-line interface for direct interaction

## 🚀 Quick Start

### Windows
```bash
# 1. Run setup
setup.bat

# 2. Configure environment
# Edit .env file with your API keys

# 3. Setup database
python setup_db.py

# 4. Run the system
run_cli.bat        # Command line interface
run_api.bat        # Web API server
```

### Linux/Mac
```bash
# 1. Run setup
./setup.sh

# 2. Configure environment  
# Edit .env file with your API keys

# 3. Setup database
python setup_db.py

# 4. Run the system
./run_cli.sh       # Command line interface  
./run_api.sh       # Web API server
```

## 📋 Requirements

### Dependencies
- Python 3.8+
- PostgreSQL database
- OpenAI API key
- Firecrawl API key

### Python Packages
- openai-agents
- firecrawl-py
- psycopg2-binary
- python-dotenv
- fastapi
- uvicorn
- pydantic

## ⚙️ Configuration

### Environment Variables (.env)
```env
# OpenAI API
OPENAI_API_KEY=your_openai_api_key_here

# Firecrawl API
FIRECRAWL_API_KEY=your_firecrawl_api_key_here

# PostgreSQL Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=finance_db
DB_USER=your_db_user
DB_PASSWORD=your_db_password

# Session Storage
SESSION_DB_PATH=sessions.db
```

### Database Setup
The system requires PostgreSQL with these tables:
- `financial_records`: Revenue, expenses, profit data
- `portfolio`: Stock holdings and performance
- `transactions`: Individual transaction records

Run `python setup_db.py` to create tables and sample data.

## 💻 Usage Examples

### Command Line Interface
```bash
$ python main.py

🏦 Finance Agent System
==================================================
Ask me about financial data, market trends, or your portfolio!
Type 'quit' to exit, 'clear' to clear conversation history
==================================================

💬 You: Hello!
🤖 Agent: Hello! I'm your finance agent assistant. I can help you with:
- Market analysis and trends
- Portfolio performance reviews  
- Financial data queries
- Expense analysis
- Investment recommendations

What would you like to know about your finances today?

💬 You: What's our revenue trend for the last 3 months?
🤖 Agent: Thinking...
🤖 Agent: Based on your financial records for the last 3 months:

**Revenue Trends Analysis:**
- Month 1: $140,000 (25% profit margin)
- Month 2: $145,000 (22% profit margin)  
- Month 3: $150,000 (20% profit margin)

**Key Insights:**
- Revenue showing positive growth trend (+7.1% overall)
- Profit margins declining slightly (cost management opportunity)
- Consistent monthly growth pattern

**Recommendations:**
- Monitor expense growth to maintain profit margins
- Continue current revenue growth strategies
- Review cost structure for optimization opportunities
```

### Web API Usage
```bash
# Start API server
uvicorn api:app --host 0.0.0.0 --port 8000

# Or use the provided script
./run_api.sh
```

#### API Endpoints
- `POST /query` - Process financial queries
- `POST /clear-session` - Clear session history
- `GET /health` - Health check
- `GET /docs` - API documentation

#### Example API Request
```python
import requests

response = requests.post("http://localhost:8000/query", json={
    "query": "What's the current tech sector performance?",
    "session_id": "user_123"
})

print(response.json())
```

## 🧪 Testing

### Run Examples
```bash
python examples.py
```

### Test Specific Features
```bash
# Test system with sample queries
python main.py test

# Test API endpoints
curl -X POST "http://localhost:8000/query" \
     -H "Content-Type: application/json" \
     -d '{"query": "Hello", "session_id": "test"}'
```

## 📁 Project Structure

```
bg_agent/
├── agents.py              # Main agent definitions
├── api.py                 # FastAPI web server
├── config.py              # Configuration management
├── database.py            # PostgreSQL operations
├── examples.py            # Usage examples and tests
├── main.py                # CLI application entry point
├── setup_db.py            # Database setup script
├── utils.py               # Utility functions
├── web_research.py        # Firecrawl web research
├── requirements.txt       # Python dependencies
├── .env.example           # Environment template
├── README.md              # This file
├── setup.sh / setup.bat   # Setup scripts
├── run_cli.sh / run_cli.bat    # CLI runners
└── run_api.sh / run_api.bat    # API server runners
```

## 🔧 Advanced Configuration

### Custom Database Schema
Modify `setup_db.py` to customize database tables for your specific needs.

### Agent Customization
Edit `agents.py` to:
- Modify agent instructions
- Add new tools and functions
- Change model configurations
- Customize handoff behavior

### Web Research Sources
Update `web_research.py` to:
- Add new financial data sources
- Modify scraping parameters
- Implement custom data parsers

## 🚨 Troubleshooting

### Common Issues

1. **Database Connection Error**
   - Verify PostgreSQL is running
   - Check database credentials in .env
   - Ensure database exists

2. **API Key Errors**
   - Verify OpenAI API key is valid
   - Check Firecrawl API key
   - Ensure sufficient API credits

3. **Import Errors**
   - Run `pip install -r requirements.txt`
   - Check Python version (3.8+ required)
   - Verify virtual environment activation

4. **Agent Not Responding**
   - Check internet connectivity
   - Verify API endpoints are accessible
   - Review logs for error messages

### Debug Mode
Set logging level to DEBUG in config for detailed logs:
```python
import logging
logging.basicConfig(level=logging.DEBUG)
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests for new functionality
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🙏 Acknowledgments

- OpenAI Agents Framework
- Firecrawl API
- PostgreSQL
- FastAPI
- The open-source community

## 📞 Support

For support and questions:
- Check the troubleshooting section
- Review the examples in `examples.py`
- Open an issue on GitHub
- Check API documentation at `/docs`
