export type NoteApiResponse = {
  note?: Record<string, unknown>;
  notes?: Array<Record<string, unknown>>;
  [key: string]: unknown;
};

export type NoteWithV2Fields<T extends Record<string, unknown> = Record<string, unknown>> = T & {
  formattedDate: string;
  apiVersion: 'v2';
};

export function addV2Fields<T extends Record<string, unknown>>(note: T): NoteWithV2Fields<T> {
  const dateValue = note.updatedAt || note.createdAt;
  const parsedDate = dateValue ? new Date(String(dateValue)) : new Date();
  const validDate = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  return {
    ...note,
    formattedDate: validDate.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    apiVersion: 'v2',
  };
}

export function formatNoteV2<T extends Record<string, unknown>>(note: T): NoteWithV2Fields<T> {
  return addV2Fields(note);
}

export function formatNotesCollectionV2<T extends Record<string, unknown>>(
  notes: T[]
): Array<NoteWithV2Fields<T>> {
  return notes.map((n) => addV2Fields(n));
}

export async function formatV2NoteResponse(
  response: Response,
  shape: 'collection' | 'single',
): Promise<Response> {
  if (!response.ok) return response;

  const body = (await response.json()) as NoteApiResponse;
  const formattedBody =
    shape === 'collection'
      ? {
          ...body,
          notes: Array.isArray(body.notes)
            ? formatNotesCollectionV2(body.notes)
            : body.notes,
        }
      : {
          ...body,
          note: body.note ? formatNoteV2(body.note) : body.note,
        };

  return Response.json(formattedBody, {
    status: response.status,
    headers: response.headers,
  });
}
