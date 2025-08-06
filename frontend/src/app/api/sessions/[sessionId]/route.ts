// DELETE /api/sessions/[sessionId] - Delete a session
export async function DELETE(
  req: Request,
  { params }: { params: { sessionId: string } }
) {
  try {
    const sessionId = params.sessionId

    // Make request to Python backend to delete session
    const response = await fetch(`http://localhost:8001/sessions/${sessionId}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok && response.status !== 404) {
      throw new Error(`Backend responded with status: ${response.status}`)
    }

    return new Response(null, { status: 204 })

  } catch (error) {
    console.error('Session DELETE API error:', error)
    // Return success even if backend is not available
    return new Response(null, { status: 204 })
  }
}

// PATCH /api/sessions/[sessionId] - Update session (e.g., title)
export async function PATCH(
  req: Request,
  { params }: { params: { sessionId: string } }
) {
  try {
    const sessionId = params.sessionId
    const updates = await req.json()

    // Make request to Python backend to update session
    const response = await fetch(`http://localhost:8001/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(updates)
    })

    if (!response.ok) {
      throw new Error(`Backend responded with status: ${response.status}`)
    }

    const data = await response.json()
    return Response.json(data)

  } catch (error) {
    console.error('Session PATCH API error:', error)
    
    // Fallback: return the updates if backend is not available
    return Response.json({
      session_id: params.sessionId,
      updated_at: new Date().toISOString(),
      ...await req.json()
    })
  }
}

// POST /api/sessions/[sessionId]/clear - Clear session messages
export async function POST(
  req: Request,
  { params }: { params: { sessionId: string } }
) {
  try {
    const sessionId = params.sessionId

    // Make request to Python backend to clear session
    const response = await fetch(`http://localhost:8001/sessions/${sessionId}/clear`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok && response.status !== 404) {
      throw new Error(`Backend responded with status: ${response.status}`)
    }

    return Response.json({ success: true })

  } catch (error) {
    console.error('Session CLEAR API error:', error)
    // Return success even if backend is not available
    return Response.json({ success: true })
  }
}
