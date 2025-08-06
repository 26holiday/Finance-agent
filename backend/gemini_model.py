"""Gemini model implementation for Google Generative AI."""

from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING, Any, Dict, List
from datetime import datetime

from google import genai
from google.genai import types
from langfuse import get_client
from openai.types.responses import (
    Response,
    ResponseOutputMessage,
    ResponseOutputText,
    ResponseStreamEvent,
    
)
from openai.types.responses.response_usage import ResponseUsage, InputTokensDetails, OutputTokensDetails

from agents import Handoff
from agents.items import TResponse, TResponseInputItem, TResponseStreamEvent
from agents import Tool
from agents.models.interface import Model, ModelTracing
from agents.items import ModelResponse
from agents.usage import Usage
from schemas import ResponseOutputToolCall

if TYPE_CHECKING:
    from agents.agent_output import AgentOutputSchemaBase
    from agents.model_settings import ModelSettings

# Type alias for ModelResponse (use agents.items.ModelResponse)
# ModelResponse = AgentModelResponse


class GeminiModel(Model):
    """Gemini model implementation using Google's GenAI library."""

    def __init__(
        self,
        model_name: str = "gemini-2.5-flash-lite",
        api_key: str | None = None,
        enable_grounding: bool = False,
        grounding_config: Dict[str, Any] | None = None,
    ):
        """Initialize the Gemini model.
        
        Args:
            model_name: The Gemini model to use (e.g., "gemini-2.5-flash", "gemini-pro")
            api_key: Google API key. If None, will use environment variable
            enable_grounding: Whether to enable Google Search grounding
            grounding_config: Configuration for grounding tool
        """
        self.model_name = model_name
        self.client = genai.Client(api_key=api_key) if api_key else genai.Client()
        self.enable_grounding = enable_grounding
        self.grounding_config = grounding_config or {}

    def _create_grounding_tool(self) -> types.Tool | None:
        """Create a grounding tool if enabled."""
        if not self.enable_grounding:
            return None
        
        return types.Tool(
            google_search=types.GoogleSearch(**self.grounding_config)
        )

    def _convert_tools_to_gemini(self, tools: list[Tool]) -> list[types.Tool]:
        """Convert Agent tools to Gemini tool format."""
        gemini_tools = []
        
        for tool in tools:
            # Convert to function calling format
            function_tool = types.Tool(
                function_declarations=[
                    types.FunctionDeclaration(
                        name=tool.name,
                        description=tool.description,
                        parameters=tool.parameters_json_schema if hasattr(tool, 'parameters_json_schema') else {},
                    )
                ]
            )
            gemini_tools.append(function_tool)
        
        return gemini_tools

    def _convert_input_to_gemini(
        self, 
        system_instructions: str | None,
        input: str | list[TResponseInputItem]
    ) -> tuple[str | None, str]:
        """Convert input to Gemini format."""
        if isinstance(input, str):
            return system_instructions, input
        
        # Convert list of response items to text
        content_parts = []
        for item in input:
            if isinstance(item, dict):
                if item.get("role") == "user":
                    content_parts.append(item.get("content", ""))
                elif item.get("role") == "assistant":
                    content_parts.append(f"Assistant: {item.get('content', '')}")
                elif item.get("role") == "system":
                    # Merge system messages into system instructions
                    if system_instructions:
                        system_instructions += f"\n{item.get('content', '')}"
                    else:
                        system_instructions = item.get("content", "")
        
        combined_content = "\n".join(content_parts)
        return system_instructions, combined_content

    def _create_generation_config(
        self, 
        model_settings: ModelSettings,
        tools: list[Tool],
        grounding_tool: types.Tool | None = None
    ) -> types.GenerateContentConfig:
        """Create generation configuration from model settings."""
        config_tools = []
        
        # Add grounding tool if enabled
        if grounding_tool:
            config_tools.append(grounding_tool)
        
        # Add converted agent tools
        config_tools.extend(self._convert_tools_to_gemini(tools))
        
        config_dict = {}
        
        if config_tools:
            config_dict["tools"] = config_tools
        
        if model_settings.temperature is not None:
            config_dict["temperature"] = model_settings.temperature
        
        if model_settings.top_p is not None:
            config_dict["top_p"] = model_settings.top_p
        
        if model_settings.max_tokens is not None:
            config_dict["max_output_tokens"] = model_settings.max_tokens
        
        return types.GenerateContentConfig(**config_dict)

    def _convert_grounding_to_dict(self, grounding_metadata: types.GroundingMetadata) -> Dict[str, Any]:
        """Converts the GroundingMetadata object to a JSON-serializable dictionary."""
        output = {}
        if hasattr(grounding_metadata, 'web_search_queries') and grounding_metadata.web_search_queries:
            output['search_queries'] = list(grounding_metadata.web_search_queries)

        if hasattr(grounding_metadata, 'grounding_chunks') and grounding_metadata.grounding_chunks:
            output['sources'] = [
                {
                    'title': getattr(chunk.web, 'title', ''),
                    'uri': getattr(chunk.web, 'uri', '')
                }
                for chunk in grounding_metadata.grounding_chunks if hasattr(chunk, 'web')
            ]
        return output

    def _create_model_response(
        self,
        gemini_response: Any,
        request_id: str | None = None
    ) -> ModelResponse:
        """Convert Gemini response to ModelResponse format with a tool call for grounding."""
        text_content = ""
        grounding_metadata = None
        response_content = []

        if hasattr(gemini_response, 'candidates') and gemini_response.candidates:
            candidate = gemini_response.candidates[0]
            if hasattr(candidate, 'content') and candidate.content and candidate.content.parts:
                text_content = candidate.content.parts[0].text or ""

            if hasattr(candidate, 'grounding_metadata'):
                grounding_metadata = candidate.grounding_metadata

        # 1. Add the main text response
        response_content.append(ResponseOutputText(text=text_content, type="output_text", annotations=[]))

        # 2. If grounding is available, create and add a tool call
        if grounding_metadata:
            grounding_dict = self._convert_grounding_to_dict(grounding_metadata)
            tool_call = ResponseOutputToolCall(
                id=f"tool_call_{uuid.uuid4()}",
                type="tool_call",
                name="Google Search_grounding",
                input=json.dumps(grounding_dict, indent=2)
            )
            response_content.append(tool_call)

        # 3. Assemble the final response object
        usage_metadata = getattr(gemini_response, 'usage_metadata', None)
        
        # Ensure all token counts are integers, never None
        input_tokens = 0
        output_tokens = 0
        total_tokens = 0
        
        if usage_metadata:
            input_tokens = getattr(usage_metadata, 'prompt_token_count', 0) or 0
            output_tokens = getattr(usage_metadata, 'candidates_token_count', 0) or 0
            total_tokens = getattr(usage_metadata, 'total_token_count', 0) or 0
            
            # If total_tokens is 0 or None, calculate from input + output
            if total_tokens == 0:
                total_tokens = input_tokens + output_tokens

        usage = Usage(requests=1, input_tokens=input_tokens, output_tokens=output_tokens, total_tokens=total_tokens)

        output_message = ResponseOutputMessage(
            id=str(uuid.uuid4()),
            content=response_content,
            role="assistant",
            type="message",
            status="completed"
        )

        return ModelResponse(output=[output_message], usage=usage, response_id=request_id)

    async def get_response(
        self,
        system_instructions: str | None,
        input: str | list[TResponseInputItem],
        model_settings: ModelSettings,
        tools: list[Tool],
        output_schema: AgentOutputSchemaBase | None,
        handoffs: list[Handoff],
        tracing: ModelTracing,
        *,
        previous_response_id: str | None,
        prompt: Any | None,
    ) -> ModelResponse:
        """Get a response from the Gemini model."""
        
        # Create grounding tool if enabled
        grounding_tool = self._create_grounding_tool()
        
        # Convert input to Gemini format
        system_prompt, content = self._convert_input_to_gemini(system_instructions, input)
        
        # Create generation config
        config = self._create_generation_config(model_settings, tools, grounding_tool)
        
        # Simple logging approach since direct span creation isn't working
        # The main trace in final_agent.py will capture the overall execution
        start_time = datetime.now()
        
        try:
            # Make the request to Gemini
            response = self.client.models.generate_content(
                model=self.model_name,
                contents=f'System prompt: {system_prompt}\nContent: {content}',
                config=config,
            )
            
            model_response = self._create_model_response(response, previous_response_id)
            
            # Log success for debugging
            execution_time = (datetime.now() - start_time).total_seconds()
            print(f"🤖 Gemini API call completed in {execution_time:.2f}s - {model_response.usage.total_tokens if model_response.usage else 0} tokens")
            
            return model_response
            
        except Exception as e:
            # Log error for debugging
            execution_time = (datetime.now() - start_time).total_seconds()
            print(f"❌ Gemini API call failed after {execution_time:.2f}s: {str(e)}")
            
            # Convert to a proper error response
            error_usage = Usage(
                requests=1,
                input_tokens=0,
                output_tokens=0,
                total_tokens=0,
            )
            
            error_message = ResponseOutputMessage(
                id=str(uuid.uuid4()),
                content=[ResponseOutputText(text=f"Error: {str(e)}", type="output_text", annotations=[])],
                role="assistant",
                refusal=str(e),
                type="message",
                status="incomplete",
            )
            
            error_response = ModelResponse(
                output=[error_message],
                usage=error_usage,
                response_id=None,
            )
            
            return error_response

    def stream_response(
        self,
        system_instructions: str | None,
        input: str | list[TResponseInputItem],
        model_settings: ModelSettings,
        tools: list[Tool],
        output_schema: AgentOutputSchemaBase | None,
        handoffs: list[Handoff],
        tracing: ModelTracing,
        *,
        previous_response_id: str | None,
        prompt: Any | None,
    ) -> AsyncIterator[TResponseStreamEvent]:
        """Stream a response from the Gemini model."""
        
        async def _stream():
            # For now, implement as a single response with tracing
            # TODO: Implement actual streaming when Gemini supports it
            response = await self.get_response(
                system_instructions,
                input,
                model_settings,
                tools,
                output_schema,
                handoffs,
                tracing,  # Pass tracing to get_response
                previous_response_id=previous_response_id,
                prompt=prompt,
            )
            
            # Convert to stream event format
            # This is a simplified implementation - you may need to adjust based on actual ResponseStreamEvent structure
            stream_event = {
                "type": "response.done",
                "response": response,
            }
            
            yield stream_event
        
        return _stream()


class GeminiProvider:
    """Provider for Gemini models."""
    
    def __init__(
        self,
        api_key: str | None = None,
        default_model: str = "gemini-2.5-flash",
        enable_grounding: bool = False,
        grounding_config: Dict[str, Any] | None = None,
    ):
        """Initialize the Gemini provider.
        
        Args:
            api_key: Google API key
            default_model: Default model to use
            enable_grounding: Whether to enable Google Search grounding by default
            grounding_config: Default grounding configuration
        """
        self.api_key = api_key
        self.default_model = default_model
        self.enable_grounding = enable_grounding
        self.grounding_config = grounding_config or {}

    def get_model(self, model_name: str | None) -> Model:
        """Get a Gemini model by name."""
        model_to_use = model_name or self.default_model
        
        return GeminiModel(
            model_name=model_to_use,
            api_key=self.api_key,
            enable_grounding=self.enable_grounding,
            grounding_config=self.grounding_config,
        )
