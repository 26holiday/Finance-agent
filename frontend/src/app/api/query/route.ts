import { nanoid } from 'nanoid'

interface QueryRequest {
  query: string
  session_id?: string | null
  user_id?: string
}

export async function POST(req: Request) {
  try {
    const { query, session_id, user_id = 'web_user' }: QueryRequest = await req.json()
    
    if (!query || typeof query !== 'string' || query.trim().length === 0) {
      return new Response('No query provided', { status: 400 })
    }

    const currentSessionId = session_id || nanoid()

    // Make request to Python backend
    const response = await fetch('http://localhost:8001/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: query.trim(),
        session_id: currentSessionId,
        user_id
      })
    })

    if (!response.ok) {
      if (response.status === 500) {
        throw new Error('Backend server error. Please try again later.')
      } else if (response.status === 404) {
        throw new Error('Backend service is not available. Please ensure the Python backend is running.')
      } else {
        throw new Error(`Backend responded with status: ${response.status}`)
      }
    }

    const data = await response.json()
    
    // Return the structured response expected by the frontend
    return Response.json({
      session_id: currentSessionId,
      response: data.response || data.message || 'No response received',
      timestamp: data.timestamp || new Date().toISOString(),
      execution_steps: data.execution_steps || [],
      total_execution_time_ms: data.total_execution_time_ms || 0,
      total_tool_calls: data.total_tool_calls || 0,
      agents_involved: data.agents_involved || []
    })

  } catch (error) {
    console.error('Query API error:', error)
    const errorMessage = error instanceof Error ? error.message : 'Internal server error'
    
    // Check if it's a connection error
    if (errorMessage.includes('fetch')) {
      return new Response('Backend service is unavailable. Please ensure the Python backend is running on port 8001.', { status: 503 })
    }
    
    return new Response(errorMessage, { status: 500 })
  }
}
