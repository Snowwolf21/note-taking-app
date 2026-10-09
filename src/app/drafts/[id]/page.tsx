import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Draft | Inkwell',
  description: 'Edit your draft in Inkwell.',
};

export default async function DraftDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WorkspaceApp initialView="drafts" initialNoteId={id} />;
}
