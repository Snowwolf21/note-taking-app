import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Trash | Inkwell',
  description: 'Deleted notes you can still restore.',
};

export default function TrashPage() {
  return <WorkspaceApp />;
}
