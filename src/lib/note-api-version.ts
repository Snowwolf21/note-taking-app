type NoteApiResponse = {
  note?: Record<string, unknown>;
  notes?: Array<Record<string, unknown>>;
  [key: string]: unknown;
};

function addV2Fields(note: Record<string, unknown>): Record<string, unknown> {
  return {
    ...note,
    formattedDate: new Date(String(note.updatedAt)).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    apiVersion: 'v2',
  };
}

export async function formatV2NoteResponse(
  response: Response,
  shape: 'collection' | 'single',
): Promise<Response> {
  if (!response.ok) return response;

  const body = await response.json() as NoteApiResponse;
  const formattedBody = shape === 'collection'
    ? {
        ...body,
        notes: Array.isArray(body.notes) ? body.notes.map(addV2Fields) : body.notes,
      }
    : {
        ...body,
        note: body.note ? addV2Fields(body.note) : body.note,
      };

  return Response.json(formattedBody, {
    status: response.status,
    headers: response.headers,
  });
}
