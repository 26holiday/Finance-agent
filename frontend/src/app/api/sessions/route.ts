import { nanoid } from 'nanoid'

// GET /api/sessions - Get all sessions for a user
export async function GET(req: Request) {
  try {
    // Make request to Python backend to get sessions
    const response = await fetch('http://localhost:8001/sessions', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok) {
      if (response.status === 404) {
        // Return empty sessions if backend doesn't have sessions endpoint yet
        return Response.json({ sessions: [] })
      }
      throw new Error(`Backend responded with status: ${response.status}`)
    }

    const sessions = await response.json()
    
    // Transform backend sessions to frontend format
    const transformedSessions = sessions.map((session: any) => ({
      id: session.session_id,
      title: `Session ${session.session_id.slice(-8)}`,
      created_at: session.created_at,
      updated_at: session.last_activity,
      message_count: session.message_count,
      preview: `${session.message_count} messages`
    }))
    
    return Response.json({ sessions: transformedSessions })

  } catch (error) {
    console.error('Sessions GET API error:', error)
    // Return empty sessions if backend is not available
    return Response.json({ sessions: [] })
  }
}

// POST /api/sessions - Create a new session
export async function POST(req: Request) {
  try {
    const { user_id = 'web_user', title = 'New Chat' } = await req.json()
    const session_id = nanoid()

    // Make request to Python backend to create session
    const response = await fetch('http://localhost:8001/sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        session_id,
        user_id,
        title
      })
    })

    if (!response.ok) {
      throw new Error(`Backend responded with status: ${response.status}`)
    }

    const data = await response.json()
    return Response.json({
      session_id,
      title,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...data
    })

  } catch (error) {
    console.error('Sessions POST API error:', error)
    
    // Fallback: create session locally if backend is not available
    const session_id = nanoid()
    return Response.json({
      session_id,
      title: 'New Chat',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      message_count: 0
    })
  }
}
