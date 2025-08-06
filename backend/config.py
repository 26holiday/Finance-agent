import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# OpenAI Configuration
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

# Firecrawl Configuration
FIRECRAWL_API_KEY = os.getenv("FIRECRAWL_API_KEY")

# Google Gemini Configuration
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY")

# Database Configuration
DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", "5432")),
    "database": os.getenv("DB_NAME", "findb_new"),
    "user": "postgres",
    "password": "12345678"
}

# Session Configuration
SESSION_DB_PATH = os.getenv("SESSION_DB_PATH", "sessions.db")

# Model Configuration
DEFAULT_MODEL = "gpt-4.1-mini"
ADVANCED_MODEL = "gpt-4.1-mini"

GEMINI_MODEL_NAME = "gemini-2.5-flash-lite"

SUPABASE_URL = os.getenv("SUPABASE_URL")