# Gemini Model Integration

This directory contains a custom implementation of the Gemini model for use with the Agents framework, including optional Google Search grounding support.

## Features

- **GeminiModel**: A complete implementation of the Model interface for Google's Gemini models
- **GeminiProvider**: A provider class for managing Gemini models
- **Grounding Support**: Optional integration with Google Search for up-to-date information
- **Tool Support**: Converts Agent tools to Gemini function calling format
- **Streaming**: Basic streaming support (can be enhanced for real streaming)

## Installation

1. Install the required dependencies:
```bash
pip install -r gemini_requirements.txt
```

2. Set up your Google API key:
   - Get an API key from [Google AI Studio](https://makersuite.google.com/app/apikey)
   - Create a `.env` file in the backend directory:
```
GOOGLE_API_KEY=your_api_key_here
```

## Usage

### Basic Usage

```python
from gemini_model import GeminiModel
from agents import ModelSettings

# Create a Gemini model
model = GeminiModel(
    model_name="gemini-2.5-flash",
    api_key="your_api_key"
)

# Create model settings
settings = ModelSettings(
    temperature=0.7,
    max_tokens=1000
)

# Get a response
response = await model.get_response(
    system_instructions="You are a helpful assistant.",
    input="What is the capital of France?",
    model_settings=settings,
    tools=[],
    output_schema=None,
    handoffs=[],
    tracing=ModelTracing.DISABLED,
    previous_response_id=None,
    prompt=None
)
```

### With Google Search Grounding

```python
# Enable grounding for current information
model = GeminiModel(
    model_name="gemini-2.5-flash",
    api_key="your_api_key",
    enable_grounding=True
)

# Ask questions that benefit from current information
response = await model.get_response(
    system_instructions="Use current information to answer questions.",
    input="Who won the Euro 2024 football championship?",
    # ... other parameters
)
```

### Using the Provider

```python
from gemini_model import GeminiProvider

# Create a provider with default settings
provider = GeminiProvider(
    api_key="your_api_key",
    default_model="gemini-2.5-flash",
    enable_grounding=True
)

# Get a model
model = provider.get_model("gemini-2.5-flash")
```

## Configuration Options

### GeminiModel Parameters

- `model_name`: The Gemini model to use (e.g., "gemini-2.5-flash", "gemini-pro")
- `api_key`: Google API key (optional if set in environment)
- `enable_grounding`: Whether to enable Google Search grounding
- `grounding_config`: Additional configuration for the grounding tool

### Supported Model Settings

- `temperature`: Controls randomness (0.0 to 1.0)
- `top_p`: Nucleus sampling parameter
- `max_tokens`: Maximum output tokens (`max_output_tokens` in Gemini)

## Grounding Feature

The grounding feature allows Gemini to search the web for current information when answering questions. This is particularly useful for:

- Current events and news
- Recent developments in any field
- Time-sensitive information
- Factual verification

```python
# Configure grounding with custom parameters
grounding_config = {
    # Add any specific grounding configuration here
}

model = GeminiModel(
    enable_grounding=True,
    grounding_config=grounding_config
)
```

## Integration with Agents Framework

This implementation follows the standard Agents framework Model interface, so it can be used as a drop-in replacement for other models:

```python
from agents import Agent
from gemini_model import GeminiModel

# Create an agent with Gemini model
agent = Agent(
    model=GeminiModel(enable_grounding=True),
    system_prompt="You are a helpful assistant with access to current information."
)
```

## Example Files

- `gemini_example.py`: Complete examples showing different usage patterns
- `gemini_requirements.txt`: Required dependencies
- `gemini_model.py`: The main implementation

## Notes

- The streaming implementation is currently basic and returns the full response. For real streaming, you would need to implement chunked responses.
- Tool calling support converts Agent tools to Gemini function declarations automatically.
- Error handling creates proper Response objects for failed requests.
- The implementation respects the ModelTracing settings for debugging and monitoring.

## Troubleshooting

1. **API Key Issues**: Make sure your Google API key is set correctly and has the necessary permissions.
2. **Import Errors**: Ensure the agents library is properly installed and accessible.
3. **Grounding Not Working**: Verify that your API key has access to Google Search grounding features.
4. **Tool Calling Issues**: Check that your tools have proper `parameters_json_schema` attributes.
