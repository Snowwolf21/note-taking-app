import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Note | Inkwell',
  description: 'View and edit note in Inkwell.',
};

export default async function NoteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WorkspaceApp initialView="all" initialNoteId={id} isNewNote={id === 'new'} />;
}
