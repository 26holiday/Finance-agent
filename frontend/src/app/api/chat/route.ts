import { type CoreMessage } from 'ai'
import { nanoid } from 'nanoid'

interface ChatRequest {
  messages: CoreMessage[]
  session_id?: string
}

export async function POST(req: Request) {
  try {
    const { messages, session_id }: ChatRequest = await req.json()
    
    if (!messages || messages.length === 0) {
      return new Response('No messages provided', { status: 400 })
    }

    const lastMessage = messages[messages.length - 1]
    const currentSessionId = session_id || nanoid()

    // Make streaming request to Python backend
    const response = await fetch('http://localhost:8001/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: lastMessage.content,
        session_id: currentSessionId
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

    // Stream the response directly from backend
    return new Response(response.body, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    })

  } catch (error) {
    console.error('Chat API Error:', error)
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error occurred' }),
      { 
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    )
  }
}
