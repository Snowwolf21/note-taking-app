import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Note | Inkwell',
  description: 'View and edit note in Inkwell.',
};

export default function NoteDetailPage() {
  return <WorkspaceApp />;
}
