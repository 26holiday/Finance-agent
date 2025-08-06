"""
Web research functionality using the official Firecrawl Python library.
Handles searching financial websites and news sources.
"""

import asyncio
from firecrawl import AsyncFirecrawlApp, ScrapeOptions
from typing import List, Dict, Any, Optional
import logging
from config import FIRECRAWL_API_KEY

logger = logging.getLogger(__name__)

class WebResearcher:
    def __init__(self):
        # Initialize the AsyncFirecrawlApp client with your API key
        self.firecrawl_app = AsyncFirecrawlApp(api_key=FIRECRAWL_API_KEY)

    async def search_financial_news(self, query: str, max_results: int = 5) -> List[Dict[str, Any]]:
        """
        Search for financial news using Firecrawl's native search endpoint.
        """
        try:
            response = await self.firecrawl_app.search(
                query=query,
                limit=max_results,
                scrape_options=ScrapeOptions(formats=['markdown'])
            )
            return response
        except Exception as e:
            logger.error(f"Error performing Firecrawl search for query '{query}': {e}")
            return []

# Global web researcher instance
web_researcher = WebResearcher()