import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Archived Note | Inkwell',
  description: 'View archived note in Inkwell.',
};

export default function ArchivedDetailPage() {
  return <WorkspaceApp />;
}
