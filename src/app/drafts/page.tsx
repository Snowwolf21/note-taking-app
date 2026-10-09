import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Drafts | Inkwell',
  description: 'Your drafts in Inkwell.',
};

export default function DraftsPage() {
  return <WorkspaceApp initialView="drafts" />;
}
