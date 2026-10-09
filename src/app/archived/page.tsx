import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Archived Notes | Inkwell',
  description: 'Your archived notes in Inkwell.',
};

export default function ArchivedPage() {
  return <WorkspaceApp initialView="archived" />;
}
