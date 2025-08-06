// GET /api/sessions/[sessionId]/messages - Get messages for a session
export async function GET(
  req: Request,
  { params }: { params: { sessionId: string } }
) {
  try {
    const sessionId = params.sessionId

    // Make request to Python backend to get session messages
    const response = await fetch(`http://localhost:8001/sessions/${sessionId}/messages`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok) {
      if (response.status === 404) {
        // Return empty messages if session doesn't exist or backend doesn't have this endpoint
        return Response.json({ messages: [] })
      }
      throw new Error(`Backend responded with status: ${response.status}`)
    }

    const data = await response.json()
    return Response.json(data)

  } catch (error) {
    console.error('Session Messages GET API error:', error)
    // Return empty messages if backend is not available
    return Response.json({ messages: [] })
  }
}
