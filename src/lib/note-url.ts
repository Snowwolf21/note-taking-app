export type NotesView = 'all' | 'archived' | 'drafts' | 'trash';

export interface NoteLocation {
  view: NotesView;
  noteId: string | null;
  isNew: boolean;
  tag: string | null;
  search: string;
}

const VIEW_PATHS: Record<NotesView, string> = { all: '/notes', archived: '/archived', drafts: '/drafts', trash: '/trash' };

export function parseNoteLocation(pathname: string, params: Pick<URLSearchParams, 'get'>): NoteLocation {
  const [, section, id] = pathname.split('/');
  const segment = id ? decodeURIComponent(id) : null;
  return {
    view: section === 'archived' || section === 'drafts' || section === 'trash' ? section : 'all',
    noteId: segment === 'new' ? null : segment,
    isNew: segment === 'new',
    tag: params.get('tag') || null,
    search: params.get('search') ?? '',
  };
}

export function buildNoteUrl({ view, noteId, isNew, tag, search }: NoteLocation): string {
  const params = new URLSearchParams();
  if (tag) params.set('tag', tag);
  if (search) params.set('search', search);
  const segment = isNew ? '/new' : noteId ? `/${encodeURIComponent(noteId)}` : '';
  const query = params.toString();
  return `${VIEW_PATHS[view]}${segment}${query ? `?${query}` : ''}`;
}
