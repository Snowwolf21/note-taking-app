import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Draft | Inkwell',
  description: 'Edit your draft in Inkwell.',
};

export default function DraftDetailPage() {
  return <WorkspaceApp />;
}
