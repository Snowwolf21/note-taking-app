import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Archived Note | Inkwell',
  description: 'View archived note in Inkwell.',
};

export default async function ArchivedDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WorkspaceApp initialView="archived" initialNoteId={id} />;
}
