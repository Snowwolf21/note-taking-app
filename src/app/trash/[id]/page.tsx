import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Deleted Note | Inkwell',
  description: 'View a deleted note in Inkwell.',
};

export default function TrashDetailPage() {
  return <WorkspaceApp />;
}
