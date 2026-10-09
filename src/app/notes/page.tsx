import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Notes | Inkwell',
  description: 'Your notes and ideas in Inkwell.',
};

export default function NotesPage() {
  return <WorkspaceApp initialView="all" />;
}
